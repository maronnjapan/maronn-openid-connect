import { BACKCHANNEL_LOGOUT_EVENT } from '@maronn-openid-connect/experimental/backchannel-logout';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context.js';
import { rs256Key } from '../../../test-support/keys.js';
import { decodeJwt, es256Key, verifiesWith } from '../../../test-support/token.js';
import { createProviderConfig, type ProviderConfig, type RegisteredClient } from '../../config.js';
import { backchannelLogoutConfig } from './config.js';
import { selectLogoutTokenSigningKey, signLogoutToken } from './logout-token.js';

const CLIENT: RegisteredClient = { clientId: 'rp-client', redirectUris: ['https://rp.example.com/callback'] };
const ISSUED_AT = 1_767_225_600;

/** The settings and the ID Token signing keys of a provider with an RS256 and an ES256 key, in that order. */
async function signingDeps(config: Partial<ProviderConfig> = {}) {
  return {
    config: createProviderConfig({ issuer: TEST_ISSUER, ...config }),
    idTokenSigningKeys: [await rs256Key(), await es256Key()],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  backchannelLogoutConfig.logoutTokenExpiresIn = 120;
});

describe('selectLogoutTokenSigningKey', () => {
  // Back-Channel Logout 1.0 §2.4: signed like the ID Tokens; RS256 is the default of
  // id_token_signed_response_alg (OIDC Dynamic Client Registration 1.0 §2).
  it('should select the RS256 key for a client that registered no ID Token signing alg', async () => {
    const deps = await signingDeps();

    expect(selectLogoutTokenSigningKey(deps, CLIENT)).toBe(deps.idTokenSigningKeys[0]);
  });

  it('should select the key of the id_token_signed_response_alg of the client', async () => {
    const deps = await signingDeps();

    expect(selectLogoutTokenSigningKey(deps, { ...CLIENT, idTokenSignedResponseAlg: 'ES256' })).toBe(deps.idTokenSigningKeys[1]);
  });

  // The token endpoint signs the ID Tokens with requiredResponseSigningAlg when the client registered none.
  it('should select the key of requiredResponseSigningAlg for a client that registered no alg', async () => {
    const deps = await signingDeps({ requiredResponseSigningAlg: 'ES256' });

    expect(selectLogoutTokenSigningKey(deps, CLIENT)).toBe(deps.idTokenSigningKeys[1]);
  });

  // The token endpoint issues no ID Token to such a client: there is no key its ID Tokens are signed with.
  it('should throw when the alg of the client differs from requiredResponseSigningAlg, or no key has the alg', async () => {
    const required = await signingDeps({ requiredResponseSigningAlg: 'ES256' });
    const rsaOnly = { config: createProviderConfig({ issuer: TEST_ISSUER }), idTokenSigningKeys: [await rs256Key()] };

    expect(() => selectLogoutTokenSigningKey(required, { ...CLIENT, idTokenSignedResponseAlg: 'RS256' })).toThrow(Error);
    expect(() => selectLogoutTokenSigningKey(rsaOnly, { ...CLIENT, idTokenSignedResponseAlg: 'ES256' })).toThrow(Error);
  });
});

describe('signLogoutToken', () => {
  // Back-Channel Logout 1.0 §2.4: iss, aud, iat, exp, jti and events are REQUIRED; sub and sid both; no nonce.
  it('should sign the claims of a Logout Token with sub and sid and without a nonce', async () => {
    const deps = await signingDeps();
    const signingKey = deps.idTokenSigningKeys[0]!;

    const token = await signLogoutToken(deps, { signingKey, clientId: 'rp-client', subject: 'alice', sid: 'sid-1', issuedAt: ISSUED_AT });
    const { payload } = decodeJwt(token);

    expect(payload).toEqual({
      iss: TEST_ISSUER,
      aud: 'rp-client',
      iat: ISSUED_AT,
      exp: ISSUED_AT + 120,
      jti: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
      sub: 'alice',
      sid: 'sid-1',
    });
    expect(payload).not.toHaveProperty('nonce');
  });

  // Back-Channel Logout 1.0 §2.4 recommends explicit typing (logout+jwt, RFC 8725 §3.11); alg and kid of the ID Token key.
  it.each([
    ['RS256', 0],
    ['ES256', 1],
  ] as const)('should sign with the given %s key, with typ logout+jwt and the kid of the key', async (alg, index) => {
    const deps = await signingDeps();
    const signingKey = deps.idTokenSigningKeys[index]!;

    const token = await signLogoutToken(deps, { signingKey, clientId: 'rp-client', subject: 'alice', sid: 'sid-1', issuedAt: ISSUED_AT });

    expect(decodeJwt(token).header).toEqual({ alg, typ: 'logout+jwt', kid: signingKey.keyId });
    expect(await verifiesWith(token, signingKey)).toBe(true);
  });

  // Each token gets a jti of its own, so an RP can refuse a replayed token (Back-Channel Logout 1.0 §2.6).
  it('should give every token a new jti', async () => {
    const deps = await signingDeps();
    const input = { signingKey: deps.idTokenSigningKeys[0]!, clientId: 'rp-client', subject: 'alice', sid: 'sid-1', issuedAt: ISSUED_AT };

    const first = decodeJwt(await signLogoutToken(deps, input)).payload;
    const second = decodeJwt(await signLogoutToken(deps, input)).payload;

    expect(first.jti).not.toBe(second.jti);
  });

  it('should expire the token logoutTokenExpiresIn seconds after it was issued', async () => {
    const deps = await signingDeps();
    backchannelLogoutConfig.logoutTokenExpiresIn = 30;

    const token = await signLogoutToken(deps, {
      signingKey: deps.idTokenSigningKeys[0]!,
      clientId: 'rp-client',
      subject: 'alice',
      sid: 'sid-1',
      issuedAt: ISSUED_AT,
    });

    expect(decodeJwt(token).payload.exp).toBe(ISSUED_AT + 30);
  });
});
