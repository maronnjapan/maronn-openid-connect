import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, providerDependencies } from '../../../../test-support/context.js';
import {
  CLIENT_ID,
  NOW,
  SUBJECT,
  authorizationCodeRequest,
  decodeJwt,
  refreshTokenRequest,
  verifiesWith,
} from '../../../../test-support/token.js';
import { issueAccessToken } from './issue-access-token.js';

const USERINFO_ENDPOINT = `${TEST_ISSUER}/userinfo`;

describe('issueAccessToken', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('JWT format', () => {
    // RFC 9068 §2.1: typ is at+jwt, signed with the key the JWKS publishes.
    it('should sign an at+jwt access token with the signing key and its kid', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { accessToken } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
      });

      expect(decodeJwt(accessToken).header).toEqual({ alg: 'RS256', typ: 'at+jwt', kid: 'test-rs256-key' });
      expect(await verifiesWith(accessToken, signingKey)).toBe(true);
    });

    // RFC 9068 §2.2 / §2.2.1: iss, sub, aud, exp, iat, jti, scope, client_id and acr.
    it('should put the claims of RFC 9068 and the acr into the payload it signs and returns', async () => {
      const { deps, signingKey } = await providerDependencies({ options: { config: { accessTokenExpiresIn: 600 } } });

      const { accessToken, accessTokenPayload } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest({ scope: ['openid', 'profile'] }),
        acr: 'urn:acr:mfa',
      });

      expect(accessTokenPayload.jti).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(decodeJwt(accessToken).payload).toEqual({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        aud: [USERINFO_ENDPOINT],
        exp: NOW + 600,
        iat: NOW,
        nbf: NOW,
        jti: accessTokenPayload.jti,
        scope: 'openid profile',
        client_id: CLIENT_ID,
        acr: 'urn:acr:mfa',
      });
    });

    // OIDC Core 1.0 §2 / RFC 7662 §2.2: the steps after this one take the same time for the ID token and the record.
    it('should return the time the token was issued at, which its iat holds', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { issuedAt, accessToken } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
      });

      expect(issuedAt).toBe(NOW);
      expect(decodeJwt(accessToken).payload.iat).toBe(NOW);
    });

    it('should leave the acr claim out when the authentication has no acr', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { accessToken } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
      });

      expect(decodeJwt(accessToken).payload).not.toHaveProperty('acr');
    });
  });

  describe('Token binding', () => {
    // RFC 9449 §6.1 / RFC 7800 §3.1: a bound access token carries the confirmation of the key.
    it('should put the cnf of the binding into the payload it signs and returns', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { accessToken, accessTokenPayload } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
        binding: { cnf: { jkt: 'jkt-1' }, tokenType: 'DPoP' },
      });

      expect(decodeJwt(accessToken).payload).toEqual({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        aud: [USERINFO_ENDPOINT],
        exp: NOW + 3600,
        iat: NOW,
        nbf: NOW,
        jti: accessTokenPayload.jti,
        scope: 'openid profile',
        client_id: CLIENT_ID,
        cnf: { jkt: 'jkt-1' },
      });
      expect(accessTokenPayload).toMatchObject({ cnf: { jkt: 'jkt-1' } });
      expect(await verifiesWith(accessToken, signingKey)).toBe(true);
    });

    it('should leave the cnf claim out of a token without a binding', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { accessToken, accessTokenPayload } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
      });

      expect(decodeJwt(accessToken).payload).not.toHaveProperty('cnf');
      expect(accessTokenPayload).not.toHaveProperty('cnf');
    });
  });

  describe('Audience', () => {
    // RFC 9068 §3: aud is never empty; the UserInfo endpoint is always a member, the resource follows.
    it('should return the UserInfo endpoint followed by the requested resource as the audience', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { accessToken, audience } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest({ audience: ['https://rs.example.com'] }),
        acr: undefined,
      });

      expect(audience).toEqual([USERINFO_ENDPOINT, 'https://rs.example.com']);
      expect(decodeJwt(accessToken).payload.aud).toEqual([USERINFO_ENDPOINT, 'https://rs.example.com']);
    });

    // OAuth 2.1 §4.3.1: a refresh keeps the stored audience, which already holds the UserInfo endpoint.
    it('should keep the stored audience of a refresh token grant without repeating the UserInfo endpoint', async () => {
      const { deps, signingKey } = await providerDependencies();

      const { audience } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: refreshTokenRequest({ audience: [USERINFO_ENDPOINT, 'https://rs.example.com'] }),
        acr: undefined,
      });

      expect(audience).toEqual([USERINFO_ENDPOINT, 'https://rs.example.com']);
    });
  });

  describe('Opaque format', () => {
    it('should mint a 43-character opaque token when accessTokenFormat is opaque', async () => {
      const { deps, signingKey } = await providerDependencies({ options: { config: { accessTokenFormat: 'opaque' } } });

      const { accessToken } = await issueAccessToken(deps, {
        signingKey,
        subject: SUBJECT,
        validatedRequest: authorizationCodeRequest(),
        acr: undefined,
      });

      // 32 random bytes, base64url without padding.
      expect(accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });
  });
});
