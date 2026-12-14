import { describe, expect, it } from 'vitest';
import { createFapi2Provider, verifiedCertificateFromPem } from './index.js';
import { callback, cert, fixture, hash, issuer, keys, mtls, nonce, otherCert, post, resource, seconds, verified } from './test-helpers.js';

describe('createFapi2Provider — FAPI 2.0 OP Final', () => {
  for (const authentication of ['tls_client_auth', 'private_key_jwt'] as const) {
    for (const binding of ['mtls', 'dpop'] as const) {
      const combination = authentication + ' + ' + binding;
      for (const [jar, jarm] of [[false, false], [true, false], [false, true], [true, true]] as const) {
        it(combination + ' / OIDC / JAR=' + jar + ' JARM=' + jarm, async () => {
          const f = await fixture(authentication, binding, jar, jarm);
          const { op, dpop, opKey, jkt } = f;
          const [jwk] = (await (await op.handleRequest(new Request(issuer + '/jwks'))).json()).keys;
          expect(jwk).toEqual({ kid: opKey.keyId, use: 'sig', alg: 'ES256', kty: 'EC',
            crv: 'P-256', x: opKey.publicJwk.x, y: opKey.publicJwk.y });
          const proofBinding = binding === 'dpop' ? { dpop_jkt: jkt } : {};
          const url = await f.front({ ...proofBinding, claims: JSON.stringify({ id_token: { email: null } }) });
          const redirect = await op.handleRequest(new Request(url + '&state=ignored&nonce=ignored'));
          expect(redirect.status).toBe(303);
          const target = new URL(redirect.headers.get('location')!);
          expect(target.origin + target.pathname).toBe(callback);
          const params = target.searchParams;
          const result = jarm ? (await verified(params.get('response')!, jwk, opKey.algorithm)).claims : Object.fromEntries(params);
          expect(result).toMatchObject({ iss: issuer, state: 'transaction', code: expect.any(String) });
          if (jarm) {
            expect([...params.keys()]).toEqual(['response']);
            expect(result.aud).toBe('rp');
            expect(result.exp).toBeGreaterThan(seconds());
          }
          const response = await f.exchange({ ...f.tokenFields, code: result.code });
          const tokens = await response.json();
          expect(response.status).toBe(200);
          expect(response.headers.get('cache-control')).toBe('no-store');
          expect(tokens.token_type).toBe(binding === 'dpop' ? 'DPoP' : 'Bearer');
          expect(tokens.refresh_token).toBeTruthy();
          const id = await verified(tokens.id_token, jwk, opKey.algorithm);
          expect(id.claims).toMatchObject({ iss: issuer, sub: 'user', aud: 'rp', nonce, email: 'pat@example.org' });
          expect(id.claims.name).toBeUndefined();
          const userinfo = (binding === 'mtls' ? mtls : issuer) + '/userinfo';
          const headers = new Headers({ authorization: tokens.token_type.toLowerCase() + ' ' + tokens.access_token });
          if (binding === 'dpop') headers.set('DPoP', await dpop.proof(userinfo, { htm: 'GET', ath: await hash(tokens.access_token) }));
          const info = await op.handleRequest(new Request(userinfo, { headers }), binding === 'mtls' ? cert : undefined);
          expect(await info.json()).toEqual({ sub: 'user', name: 'Pat' });
          const refresh = { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, scope: 'accounts' };
          const renewed = await (await f.exchange(refresh, await keys())).json();
          expect(renewed.access_token).not.toBe(tokens.access_token);
          expect(renewed.scope).toBe('accounts');
          expect(renewed.refresh_token).toBeUndefined();
          expect((await f.exchange(refresh)).status).toBe(200);
        });
      }

      it(combination + ' / OAuth without openid and Client Credentials', async () => {
        const f = await fixture(authentication, binding);
        const code = await f.code({ scope: 'accounts', state: '', nonce: '' });
        const oauth = await (await f.exchange({ ...f.tokenFields, code })).json();
        expect(oauth.access_token).toBeTruthy();
        expect(oauth.id_token).toBeUndefined();
        const response = await f.exchange(f.cc);
        const token = await response.json();
        expect(response.status).toBe(200);
        expect(token.id_token).toBeUndefined();
        expect(token.refresh_token).toBeUndefined();
        const headers = new Headers({ authorization: token.token_type.toUpperCase() + ' ' + token.access_token });
        if (binding === 'dpop') {
          headers.set('DPOP', await f.dpop.proof('HTTPS://RS.EXAMPLE:443/accounts', { htm: 'GET', ath: await hash(token.access_token) }));
        }
        const access = await f.op.verifyAccessToken(new Request(resource + '?page=1', { headers }), resource,
          ['accounts'], binding === 'mtls' ? cert : undefined);
        expect(access).toMatchObject({ scope: 'accounts', client_id: 'rp', aud: resource,
          cnf: binding === 'mtls' ? { 'x5t#S256': await hash(cert.der) } : { jkt: f.jkt } });
        expect(access).not.toHaveProperty('sub');
      });
    }
  }

  it('publishes matching OIDC and OAuth metadata and resolves the advertised mTLS endpoint', async () => {
    const { op } = await fixture('private_key_jwt', 'dpop', true, true);
    const oidc = await (await op.handleRequest(new Request(issuer + '/.well-known/openid-configuration'))).json();
    const oauth = await (await op.handleRequest(new Request('https://op.example/.well-known/oauth-authorization-server/fapi'))).json();
    expect(oidc).toEqual(oauth);
    expect(oidc).toMatchObject({
      issuer, require_pushed_authorization_requests: true, authorization_response_iss_parameter_supported: true,
      response_types_supported: ['code'], code_challenge_methods_supported: ['S256'],
      require_signed_request_object: true, authorization_signing_alg_values_supported: ['ES256'],
      dpop_signing_alg_values_supported: ['ES256', 'PS256', 'EdDSA'],
      mtls_endpoint_aliases: { token_endpoint: mtls + '/token' },
    });
    expect(JSON.stringify(oidc)).not.toContain('RS256');
    expect((await op.handleRequest(new Request(issuer + '/authorize'))).headers.has('access-control-allow-origin')).toBe(false);
    expect((await op.handleRequest(new Request(mtls + '/authorize'))).status).toBe(404);
  });

  it('advertises client assertion algorithms separately from response signing for all three endpoints', async () => {
    for (const method of ['private_key_jwt', 'tls_client_auth'] as const) {
      const { op } = await fixture(method);
      const meta = await (await op.handleRequest(new Request(issuer + '/.well-known/openid-configuration'))).json();
      for (const name of ['token', 'introspection', 'revocation']) {
        expect(meta[name + '_endpoint_auth_signing_alg_values_supported']).toEqual(
          method === 'private_key_jwt' ? ['ES256', 'PS256', 'EdDSA'] : undefined,
        );
      }
      expect(meta.introspection_signing_alg_values_supported).toEqual(['ES256']);
    }
  });

  it('retains the exact registered query on approval and denial for both response modes', async () => {
    for (const jarm of [true, false]) {
      const f = await fixture('tls_client_auth', 'mtls', false, jarm);
      const redirectUri = callback + '?name=A%20B&flag&fmt=~%2f&tag=1&tag=2';
      for (const approved of [true, false]) {
        const op = await createFapi2Provider({
          ...f.options, clients: [{ ...f.client, redirectUris: [redirectUri] }],
          authorize: approved ? f.options.authorize : async () => ({ error: 'access_denied' }),
        });
        const par = await post(op, '/par', { ...f.fields, redirect_uri: redirectUri }, cert);
        const uri = (await par.json()).request_uri;
        const res = await op.handleRequest(new Request(issuer + '/authorize?client_id=rp&request_uri=' + uri));
        expect(res.status).toBe(303);
        const location = res.headers.get('location')!;
        expect(location.startsWith(redirectUri + '&')).toBe(true);
        const params = new URL(location).searchParams;
        expect(params.has(jarm ? 'response' : approved ? 'code' : 'error')).toBe(true);
      }
    }
  });

  it('rejects callbacks that need URL parser repair before becoming absolute HTTPS URIs', async () => {
    const { options, client } = await fixture();
    for (const uri of ['https:rp.example/cb', 'https:///rp.example/cb', callback + ' bad', callback + '%xx', callback + '\\other']) {
      await expect(createFapi2Provider({ ...options, clients: [{ ...client, redirectUris: [uri] }] })).rejects.toThrow();
    }
  });

  it('returns only the authorized subject and signs active and inactive introspection responses', async () => {
    const f = await fixture();
    const tokens = await (await f.exchange({ ...f.tokenFields, code: await f.code({ scope: 'openid' }) })).json();
    const { publicJwk, algorithm } = f.opKey;
    const id = await verified(tokens.id_token, publicJwk, algorithm);
    expect(id.claims.nonce).toBe(nonce);
    const headers = { authorization: 'Bearer ' + tokens.access_token };
    const info = await f.op.handleRequest(new Request(issuer + '/userinfo', { headers }), cert);
    expect(await info.json()).toEqual({ sub: id.claims.sub });
    for (const active of [true, false]) {
      const response = await post(f.op, '/introspect', { client_id: 'other', token: tokens.access_token },
        otherCert, { accept: 'application/token-introspection+jwt' });
      const result = await verified(await response.text(), publicJwk, algorithm);
      expect(result.header.typ).toBe('token-introspection+jwt');
      expect(result.claims).toMatchObject({ iss: issuer, aud: 'other' });
      const details = result.claims.token_introspection;
      if (active) {
        expect(details).toMatchObject({ active: true, client_id: 'rp', aud: resource, scope: 'openid' });
        const revoked = await post(f.op, '/revoke', { client_id: 'rp', token: tokens.access_token }, cert);
        expect(revoked.status).toBe(200);
      } else {
        expect(details).toEqual({ active: false });
      }
    }
  });

  it('issues only a sender-constrained access token for client credentials', async () => {
    const f = await fixture('private_key_jwt', 'dpop');
    const response = await f.exchange(f.cc);
    expect(response.status).toBe(200);
    const tokens = await response.json();
    expect(tokens).toMatchObject({ token_type: 'DPoP', scope: 'accounts', access_token: expect.any(String) });
    expect(tokens.id_token).toBeUndefined();
    expect(tokens.refresh_token).toBeUndefined();
  });

  for (const alg of ['PS256', 'EdDSA'] as const) {
    it('uses ' + alg + ' for JARM, ID Token, introspection and DPoP', async () => {
      const f = await fixture('tls_client_auth', 'dpop', true, true, alg);
      const proof = await keys(alg);
      const res = await f.exchange({ ...f.tokenFields, code: await f.code() }, proof);
      const tokens = await res.json();
      const { algorithm, publicJwk } = f.opKey;
      expect((await verified(tokens.id_token, publicJwk, algorithm)).header.alg).toBe(alg);
      const response = await post(f.op, '/introspect', { client_id: 'other', token: tokens.access_token },
        otherCert, { accept: 'application/token-introspection+jwt' });
      const result = await verified(await response.text(), publicJwk, algorithm);
      expect(result.header).toMatchObject({ alg, typ: 'token-introspection+jwt' });
      expect(result.claims).toMatchObject({ iss: issuer, aud: 'other', token_introspection: { active: true, sub: 'user' } });
    });
  }

  it('rejects invalid startup configuration, HTTP callbacks and a mismatched public key', async () => {
    const { options, client } = await fixture();
    await expect(createFapi2Provider({ ...options, clients: [client, client] })).rejects.toThrow();
    await expect(createFapi2Provider({ ...options, issuer: 'http://op.example' })).rejects.toThrow();
    await expect(createFapi2Provider({ ...options, clients: [{ ...client, redirectUris: ['http://rp.example'] }] })).rejects.toThrow();
    await expect(createFapi2Provider({ ...options, signingKey: { ...options.signingKey, publicJwk: (await keys()).publicJwk } })).rejects.toThrow();
    expect(verifiedCertificateFromPem('-----BEGIN CERTIFICATE-----\nMAj/BBM=\n-----END CERTIFICATE-----', cert.subjectDn)).toEqual(cert);
    expect(() => verifiedCertificateFromPem('')).toThrow();
  });
});
