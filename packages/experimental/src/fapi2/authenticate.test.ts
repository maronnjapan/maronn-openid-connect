import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFapi2Provider } from './index.js';
import { cert, fixture, hash, issuer, keys, otherCert, post, resource, seconds } from './test-helpers.js';

afterEach(() => vi.useRealTimers());

describe('authenticate / verifyProof / protectedRecord', () => {
  it('requires issuer string, subject, times, non-replayed jti, correct purpose and registered asymmetric key', async () => {
    const f = await fixture('private_key_jwt');
    vi.useFakeTimers();
    const time = seconds();
    const auth = await f.assertion({ nbf: time + 10, iat: time + 10 });
    const once = { ...f.cc, ...auth };
    const responses = await Promise.all([post(f.op, '/token', once, cert), post(f.op, '/token', once, cert)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 401]);
    for (const changes of [
      { aud: [issuer] }, { aud: issuer + '/token' }, { sub: undefined }, { iss: 'other' }, { jti: undefined },
      { iat: time + 61 }, { nbf: time + 61 }, { exp: time - 1 }, { exp: undefined },
    ]) {
      expect((await post(f.op, '/token', { ...f.cc, ...await f.assertion(changes) }, cert)).status).toBe(401);
    }
    for (const header of [{ alg: 'RS256' }, { alg: 'HS256' }, { alg: 'none' }, { kid: 'unknown' }, { jwk: f.jarKey.publicJwk }]) {
      expect((await post(f.op, '/token', { ...f.cc, ...await f.assertion({}, header) }, cert)).status).toBe(401);
    }
    const wrongKey = await f.jarKey.jwt({ sub: 'rp', iss: 'rp', aud: issuer, exp: time + 120, jti: 'other' });
    expect((await post(f.op, '/token', { ...once, client_assertion: wrongKey }, cert)).status).toBe(401);
    expect((await post(f.op, '/token', { ...f.cc, ...await f.auth(), client_id: 'other' }, otherCert)).status).toBe(401);
    expect((await post(f.op, '/token', { ...f.cc, ...await f.auth() })).status).toBe(400);
  });

  it('fails closed without blaming the client when the replay store is unavailable', async () => {
    const f = await fixture('private_key_jwt', 'dpop');
    const tokens = await (await f.exchange({ ...f.tokenFields, code: await f.code() })).json();
    for (const kind of ['assertion', 'proof']) {
      const store = f.options.store;
      const op = await createFapi2Provider({ ...f.options, store: {
        ...store,
        async add(key, value, expiresAt) {
          if (key.startsWith(kind + ':')) throw new Error('private database detail');
          return store.add(key, value, expiresAt);
        },
      } });
      const token = await post(op, '/token', { ...f.cc, ...await f.assertion() }, undefined,
        { dpop: await f.dpop.proof(issuer + '/token') });
      expect(token.status).toBe(500);
      expect(await token.json()).toEqual({ error: 'server_error' });
      if (kind === 'proof') {
        const url = issuer + '/userinfo';
        const info = await op.handleRequest(new Request(url, { headers: {
          authorization: 'DPoP ' + tokens.access_token,
          dpop: await f.dpop.proof(url, { htm: 'GET', ath: await hash(tokens.access_token) }),
        } }));
        expect(info.status).toBe(500);
        expect(await info.json()).toEqual({ error: 'server_error' });
      }
    }
  });

  it('selects a compatible PS256 key among duplicate kids for both JAR and client assertions', async () => {
    const f = await fixture('private_key_jwt', 'mtls', true);
    const rsa = await keys('PS256');
    const candidates = [{ ...rsa.publicJwk, use: 'enc' }, f.jarKey.publicJwk, rsa.publicJwk];
    const client = { ...f.client, authentication: { method: 'private_key_jwt' as const, keys: candidates }, requestObjectKeys: candidates };
    const op = await createFapi2Provider({ ...f.options, clients: [client] });
    const common = { iss: 'rp', aud: issuer, nbf: seconds(), exp: seconds() + 90 };
    const result = await post(op, '/par', {
      ...await f.assertion(), client_assertion: await rsa.jwt({ ...common, jti: 'a', sub: 'rp' }),
      request: await rsa.jwt({ ...common, ...f.fields }),
    });
    expect(result.status).toBe(201);
  });

  it('ignores untrusted certificate headers, checks DN, separates methods and pins the leaf hash', async () => {
    const { op, cc, exchange } = await fixture();
    const params = { ...cc, client_id: 'rp' };
    const fake = { 'x-ssl-client-verify': 'SUCCESS', 'x-ssl-client-dn': cert.subjectDn, 'client-cert': 'anything' };
    expect((await post(op, '/token', params, undefined, fake)).status).toBe(401);
    expect((await post(op, '/token', params, otherCert)).status).toBe(401);
    expect((await post(op, '/token', params, cert, { authorization: 'Basic abc' })).status).toBe(401);
    expect((await post(op, '/token', { ...params, client_secret: 'secret' }, cert)).status).toBe(401);
    expect((await post(op, '/token', { ...params, client_assertion_type: 'jwt' }, cert)).status).toBe(401);
    const token = (await (await exchange(cc)).json()).access_token;
    const request = new Request(resource, { headers: { authorization: 'Bearer ' + token } });
    const bad = await op.verifyAccessToken(request, resource, [], { ...cert, der: otherCert.der });
    expect(bad).toMatchObject({ status: 401 });
    expect(await op.verifyAccessToken(request, resource, [])).toMatchObject({ status: 401 });
    expect(await op.verifyAccessToken(request, 'other', [], cert)).toMatchObject({ status: 401 });
    expect(await op.verifyAccessToken(request, resource, ['other'], cert)).toMatchObject({ status: 403 });
    expect(await op.verifyAccessToken(new Request(resource + '?access_token=' + token), resource, [], cert)).toMatchObject({ status: 400 });
    await post(op, '/revoke', { client_id: 'other', token }, otherCert);
    expect(await op.verifyAccessToken(request, resource, [], cert)).toMatchObject({ client_id: 'rp' });
    await post(op, '/revoke', { client_id: 'rp', token }, cert);
    expect(await op.verifyAccessToken(request, resource, [], cert)).toMatchObject({ status: 401 });
    const result = await post(op, '/introspect', { client_id: 'other', token }, otherCert);
    expect(await result.json()).toEqual({ active: false });
  });

  it('checks proof signature, public key, typ, HTU, method, time and JTI for DPoP at the token endpoint', async () => {
    const f = await fixture('tls_client_auth', 'dpop');
    vi.useFakeTimers();
    const url = issuer + '/token';
    const params = { ...f.cc, client_id: 'rp' };
    const submit = (dpop: string) => post(f.op, url, params, cert, { dpop });
    const time = seconds();
    const proof = await f.dpop.proof(url, { iat: time + 10, nbf: time + 10, exp: time + 300 });
    expect((await submit(proof)).status).toBe(200);
    expect((await submit(proof)).status).toBe(400);
    expect((await submit(await f.dpop.proof(url, { iat: time - 10 }))).status).toBe(200);
    expect((await submit(await f.dpop.proof(url + '?query#fragment'))).status).toBe(200);
    for (const change of [
      { htu: url + '/' }, { htm: 'GET' },
      { htm: undefined }, { htu: undefined }, { iat: time - 3600 }, { iat: time + 61 }, { iat: undefined },
      { exp: time }, { nbf: time + 61 }, { jti: '' }, { jti: undefined },
    ]) {
      expect(await (await submit(await f.dpop.proof(url, change))).json()).toEqual({ error: 'invalid_dpop_proof' });
    }
    const privateJwk = await crypto.subtle.exportKey('jwk', f.dpop.privateKey);
    for (const header of [
      { jwk: privateJwk }, { jwk: undefined }, { typ: 'JWT' }, { typ: undefined },
      { jwk: f.jarKey.publicJwk }, { crit: ['x'] }, { alg: 'none' }, { alg: 'RS256' },
    ]) {
      expect((await submit(await f.dpop.proof(url, {}, header))).status).toBe(400);
    }
    expect((await submit(proof + ',' + proof)).status).toBe(400);
    expect((await post(f.op, url, params, cert)).status).toBe(400);
  });

  it('rejects wrong ath, wrong key, Bearer downgrade, replay and expired access at UserInfo', async () => {
    const f = await fixture('tls_client_auth', 'dpop');
    vi.useFakeTimers();
    const token = await (await f.exchange({ ...f.tokenFields, code: await f.code() })).json();
    const ath = await hash(token.access_token);
    const url = issuer + '/userinfo';
    const get = (dpop: string, type = 'DPoP') => f.op.handleRequest(new Request(url, {
      headers: { dpop, authorization: type + ' ' + token.access_token },
    }));
    const claims = { htm: 'GET', ath };
    expect((await get(await f.dpop.proof(url, { htm: 'GET' }))).status).toBe(401);
    expect((await get(await f.dpop.proof(url, { ...claims, ath: 'wrong' }))).status).toBe(401);
    expect((await get(await f.jarKey.proof(url, claims))).status).toBe(401);
    const proof = await f.dpop.proof(url, claims);
    expect((await get(proof, 'Bearer')).status).toBe(401);
    expect((await get(proof)).status).toBe(200);
    expect((await get(proof)).status).toBe(401);
    vi.advanceTimersByTime(token.expires_in * 1000);
    expect((await get(await f.dpop.proof(url, claims))).status).toBe(401);
  });
});
