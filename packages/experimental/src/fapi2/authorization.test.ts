import { afterEach, describe, expect, it, vi } from 'vitest';
import { callback, cert, fixture, issuer, keys, otherCert, post, seconds, verified } from './test-helpers.js';

afterEach(() => vi.useRealTimers());

describe('push / authorize / exchangeCode', () => {
  it('requires authenticated PAR, exact redirect URI, code and S256, and rejects duplicate fields', async () => {
    const { op, fields, par } = await fixture();
    const direct = issuer + '/authorize?' + new URLSearchParams(fields);
    const rejected = await op.handleRequest(new Request(direct));
    expect(new URL(rejected.headers.get('location')!).searchParams.get('error')).toBe('invalid_request');
    expect((await op.handleRequest(new Request(direct.replace('rp.example', 'unregistered.example')))).status).toBe(400);
    expect((await op.handleRequest(new Request(issuer + '/par'))).status).toBe(400);
    expect((await post(op, '/par', fields)).status).toBe(401);
    for (const invalid of [
      { redirect_uri: '' }, { redirect_uri: callback + '/other' }, { response_type: 'code id_token' },
      { response_type: 'token' }, { request_uri: 'https://attacker.example/' }, { code_challenge: '' },
      { code_challenge_method: 'plain' }, { scope: 'openid unknown' }, { response_mode: 'jwt' },
    ]) {
      expect((await par(invalid)).status).toBe(400);
    }
    const body = new URLSearchParams(fields);
    body.append('client_id', 'rp');
    const duplicate = new Request(issuer + '/par', { body, method: 'POST' });
    expect((await op.handleRequest(duplicate, cert)).status).toBe(400);
  });

  it('prevents concurrent redemption, client mix-up, and code replay', async () => {
    const f = await fixture();
    const url = await f.front();
    const wrong = await f.op.handleRequest(new Request(url.replace('client_id=rp', 'client_id=other')));
    expect(wrong.status).toBe(400);
    expect(wrong.headers.has('location')).toBe(false);
    const results = await Promise.all([f.op.handleRequest(new Request(url)), f.op.handleRequest(new Request(url))]);
    const successes = results.filter(r => r.headers.get('location')?.includes('code='));
    expect(successes).toHaveLength(1);
    const location = successes[0]!.headers.get('location')!;
    const code = new URL(location).searchParams.get('code')!;
    const request = { ...f.tokenFields, code };
    const responses = await Promise.all([f.exchange(request), f.exchange(request)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 400]);
    expect(await (await f.exchange(request)).json()).toEqual({ error: 'invalid_grant' });
  });

  it('revokes the original, refreshed and refresh tokens after the code is presented again', async () => {
    const f = await fixture();
    const exchange = { ...f.tokenFields, code: await f.code() };
    const original = await (await f.exchange(exchange)).json();
    const refresh = { grant_type: 'refresh_token', refresh_token: original.refresh_token };
    const renewed = await (await f.exchange(refresh)).json();
    const info = (value: string) => f.op.handleRequest(new Request(issuer + '/userinfo',
      { headers: { authorization: 'Bearer ' + value } }), cert);
    expect((await info(renewed.access_token)).status).toBe(200);
    expect(await (await f.exchange(exchange)).json()).toEqual({ error: 'invalid_grant' });
    expect((await info(original.access_token)).status).toBe(401);
    expect((await info(renewed.access_token)).status).toBe(401);
    expect((await f.exchange(refresh)).status).toBe(400);
    const result = await post(f.op, '/introspect', { client_id: 'other', token: renewed.access_token }, otherCert);
    expect(await result.json()).toEqual({ active: false });
  });

  it('permits a second visit before the final decision and signs denial without leaking parameters', async () => {
    let calls = 0;
    const f = await fixture('tls_client_auth', 'mtls', true, true, 'ES256', async () => {
      if (++calls === 1) return new Response('consent');
      return { error: 'access_denied' };
    });
    const url = await f.front();
    expect(await (await f.op.handleRequest(new Request(url))).text()).toBe('consent');
    const denial = await f.op.handleRequest(new Request(url));
    const params = new URL(denial.headers.get('location')!).searchParams;
    expect([...params.keys()]).toEqual(['response']);
    const result = await verified(params.get('response')!, f.opKey.publicJwk, f.opKey.algorithm);
    expect(result.claims).toMatchObject({ iss: issuer, aud: 'rp', error: 'access_denied', state: 'transaction' });
    expect(result.claims.code).toBeUndefined();
    const replay = await f.op.handleRequest(new Request(url));
    const jwt = new URL(replay.headers.get('location')!).searchParams.get('response')!;
    expect((await verified(jwt, f.opKey.publicJwk, f.opKey.algorithm)).claims.error).toBe('invalid_request_uri');
  });

  it('expires a PAR reference and the authorization code at their exact boundaries', async () => {
    const f = await fixture();
    vi.useFakeTimers();
    const par = await (await f.par()).json();
    expect(par.expires_in).toBeLessThan(600);
    vi.advanceTimersByTime(par.expires_in * 1000);
    const expired = await f.op.handleRequest(new Request(issuer + '/authorize?client_id=rp&request_uri=' + par.request_uri));
    expect(new URL(expired.headers.get('location')!).searchParams.get('error')).toBe('invalid_request_uri');
    const code = await f.code();
    vi.advanceTimersByTime(60000);
    expect(await (await f.exchange({ ...f.tokenFields, code })).json()).toEqual({ error: 'invalid_grant' });
  });

  it('requires matching verifier, redirect and key, including PAR proof without dpop_jkt', async () => {
    const f = await fixture('tls_client_auth', 'dpop');
    for (const changes of [{ code_verifier: '' }, { code_verifier: 'a'.repeat(43) }, { redirect_uri: callback + '2' }]) {
      const response = await f.exchange({ ...f.tokenFields, code: await f.code(), ...changes });
      expect(response.status).toBe(400);
    }
    const other = await keys();
    const mismatched = await f.par({ dpop_jkt: f.jkt }, { dpop: await other.proof(issuer + '/par') });
    expect(mismatched.status).toBe(400);
    const code = await f.code({ dpop_jkt: f.jkt });
    expect((await f.exchange({ ...f.tokenFields, code }, other)).status).toBe(400);
    for (const proofKey of [other, f.dpop]) {
      const par = await (await f.par({}, { dpop: await f.dpop.proof(issuer + '/par') })).json();
      const redirect = await f.op.handleRequest(new Request(issuer + '/authorize?client_id=rp&request_uri=' + par.request_uri));
      const code = new URL(redirect.headers.get('location')!).searchParams.get('code')!;
      const response = await f.exchange({ ...f.tokenFields, code }, proofKey);
      expect(response.status).toBe(proofKey === other ? 400 : 200);
    }
  });

  it('rejects unsigned, tampered, expired and misdirected JAR and JARM downgrades', async () => {
    const f = await fixture('tls_client_auth', 'mtls', true, true);
    const time = seconds();
    const requests = [
      '', await f.signed() + 'a', await f.signed({}, { alg: 'none' }), await f.signed({}, { alg: 'RS256' }),
      await f.signed({}, { typ: 'dpop+jwt' }), await f.signed({ aud: ['other'] }), await f.signed({ iss: 'other' }),
      await f.signed({ exp: undefined }), await f.signed({ nbf: undefined }), await f.signed({ client_id: 'other' }),
      await f.signed({ nbf: time - 3601 }), await f.signed({ exp: time + 3610 }), await f.signed({ nbf: time + 61 }),
      await f.signed({ exp: time - 5 }), await f.signed({ response_mode: 'query' }), await f.signed({ request_uri: 'uri' }),
      await f.signed({ redirect_uri: undefined }), await f.signed({ response_mode: undefined }),
    ];
    for (const request of requests) {
      expect((await post(f.op, '/par', { client_id: 'rp', request }, cert)).status).toBe(400);
    }
    expect(await (await post(f.op, '/par', f.fields, cert)).json()).toEqual({ error: 'invalid_request' });
    expect((await post(f.op, '/par', { ...f.fields, request: await f.signed() }, cert)).status).toBe(400);
    const mixedCase = await f.signed({}, { typ: 'OautH-auThZ-REQ+jWt' });
    expect((await post(f.op, '/par', { client_id: 'rp', request: mixedCase }, cert)).status).toBe(201);
    const request = await f.signed({ aud: issuer, nonce: undefined, state: undefined }, { typ: undefined });
    const par = await (await post(f.op, '/par', { client_id: 'rp', request }, cert)).json();
    const url = issuer + '/authorize?client_id=rp&state=outside&request_uri=' + par.request_uri;
    const response = await f.op.handleRequest(new Request(url));
    const jwt = new URL(response.headers.get('location')!).searchParams.get('response')!;
    const { claims } = await verified(jwt, f.opKey.publicJwk, f.opKey.algorithm);
    expect(claims.state).toBeUndefined();
    expect(claims.code).toBeTruthy();
  });

  it('rejects grant escalation, password and refresh scope expansion or cross-client use', async () => {
    const f = await fixture();
    expect((await f.exchange({ grant_type: 'password' })).status).toBe(400);
    expect((await f.exchange({ ...f.cc, scope: 'openid' })).status).toBe(400);
    const tokens = await (await f.exchange({ ...f.tokenFields, code: await f.code() })).json();
    const refresh = { grant_type: 'refresh_token', refresh_token: tokens.refresh_token };
    expect((await f.exchange({ ...refresh, scope: 'email' })).status).toBe(400);
    expect((await post(f.op, '/token', { ...refresh, client_id: 'other' }, otherCert)).status).toBe(400);
    expect((await post(f.op, '/revoke', { client_id: 'rp', token: tokens.refresh_token }, cert)).status).toBe(200);
    expect((await f.exchange(refresh)).status).toBe(400);
  });
});
