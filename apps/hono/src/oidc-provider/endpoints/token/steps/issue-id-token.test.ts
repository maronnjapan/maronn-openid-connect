import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, providerDependencies } from '../../../../test-support/context.js';
import { rs256Key } from '../../../../test-support/keys.js';
import {
  AUTH_TIME,
  CLIENT_ID,
  NOW,
  SUBJECT,
  authorizationCodeRequest,
  decodeJwt,
  leftHalfSha256,
  refreshTokenRequest,
  verifiesWith,
} from '../../../../test-support/token.js';
import { defineFeature, type Feature } from '../../../features/feature.js';
import { sessionIdClaimOf } from '../../../session.js';
import { issueIdToken } from './issue-id-token.js';

const ACCESS_TOKEN = 'access-token-1';

/**
 * The features identifiesSessionsOf() (features/feature.ts) reads: those of
 * this app (features/enabled.ts) unless a test sets its own list. The reader
 * is replaced rather than the list, so the other hooks still come from the
 * features of this app.
 */
const sessionFeatures = vi.hoisted(() => ({ list: undefined as readonly Feature[] | undefined }));
vi.mock('../../../features/feature.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../features/feature.js')>();
  return {
    ...actual,
    identifiesSessionsOf: (features: readonly Feature[]) => actual.identifiesSessionsOf(sessionFeatures.list ?? features),
  };
});

/** A feature that has the provider identify the browser sessions to the clients (a logout feature). */
const identifyingSessions = defineFeature({ id: 'logout-notification', session: { identifiesSessions: true } });

describe('issueIdToken', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionFeatures.list = undefined;
  });

  // OIDC Core 1.0 §3.1.2.1: an ID Token is issued only for an OpenID Connect request (openid scope).
  it('should issue no ID Token when the grant has no openid scope', async () => {
    const { deps, signingKey } = await providerDependencies();

    await expect(
      issueIdToken(deps, {
        idTokenSigningKey: signingKey,
        accessToken: ACCESS_TOKEN,
        subject: SUBJECT,
        authTime: AUTH_TIME,
        nonce: 'nonce-1',
        validatedRequest: authorizationCodeRequest({ scope: ['profile'] }),
        issuedAt: NOW,
        acr: undefined,
        amr: undefined,
      }),
    ).resolves.toBeUndefined();
  });

  // OIDC Core 1.0 §2 / §3.1.3.7: a JWT signed with the ID Token key, typ JWT and its kid.
  it('should sign the ID Token with the ID Token signing key and its kid', async () => {
    const { deps } = await providerDependencies();
    const idTokenSigningKey = await rs256Key('id-token-key');

    const idToken = await issueIdToken(deps, {
      idTokenSigningKey,
      accessToken: ACCESS_TOKEN,
      subject: SUBJECT,
      authTime: AUTH_TIME,
      nonce: 'nonce-1',
      validatedRequest: authorizationCodeRequest(),
      issuedAt: NOW,
      acr: undefined,
      amr: undefined,
    });

    expect(decodeJwt(idToken ?? '').header).toEqual({ alg: 'RS256', typ: 'JWT', kid: 'id-token-key' });
    expect(await verifiesWith(idToken ?? '', idTokenSigningKey)).toBe(true);
  });

  // OIDC Core 1.0 §2 / §3.1.3.6: iss, sub, aud, exp, iat, at_hash, nonce, auth_time, acr, amr.
  it('should put the claims of the authentication and the at_hash of the access token into the payload', async () => {
    const { deps, signingKey } = await providerDependencies({ options: { config: { idTokenExpiresIn: 900 } } });

    const idToken = await issueIdToken(deps, {
      idTokenSigningKey: signingKey,
      accessToken: ACCESS_TOKEN,
      subject: SUBJECT,
      authTime: AUTH_TIME,
      nonce: 'nonce-1',
      validatedRequest: authorizationCodeRequest(),
      issuedAt: NOW,
      acr: 'urn:acr:mfa',
      amr: ['pwd', 'otp'],
    });

    expect(decodeJwt(idToken ?? '').payload).toEqual({
      iss: TEST_ISSUER,
      sub: SUBJECT,
      aud: CLIENT_ID,
      exp: NOW + 900,
      iat: NOW,
      // OIDC Core 1.0 §3.1.3.6: the left half of SHA-256 (RS256) of the access token.
      at_hash: await leftHalfSha256(ACCESS_TOKEN),
      nonce: 'nonce-1',
      auth_time: AUTH_TIME,
      acr: 'urn:acr:mfa',
      amr: ['pwd', 'otp'],
      // Back-Channel Logout 1.0 §2.1: the backchannel-logout feature of this app identifies the browser sessions.
      sid: await sessionIdClaimOf('session-1'),
    });
  });

  // OIDC Core 1.0 §12.1 / §12.2: a refresh re-issues the ID Token without the nonce.
  it('should leave nonce, acr and amr out of the ID Token of a refresh without them', async () => {
    const { deps, signingKey } = await providerDependencies();

    const idToken = await issueIdToken(deps, {
      idTokenSigningKey: signingKey,
      accessToken: ACCESS_TOKEN,
      subject: SUBJECT,
      authTime: AUTH_TIME,
      nonce: undefined,
      validatedRequest: refreshTokenRequest(),
      issuedAt: NOW,
      acr: undefined,
      amr: undefined,
    });

    expect(decodeJwt(idToken ?? '').payload).toEqual({
      iss: TEST_ISSUER,
      sub: SUBJECT,
      aud: CLIENT_ID,
      exp: NOW + 3600,
      iat: NOW,
      at_hash: await leftHalfSha256(ACCESS_TOKEN),
      auth_time: AUTH_TIME,
    });
  });

  // OIDC Front-Channel Logout 1.0 §3 / Back-Channel Logout 1.0 §2.1: an OP that passes sid in its logout
  // notifications puts the same sid into its ID Tokens.
  describe('sid', () => {
    /** Issue the ID Token of a validated request for the subject. */
    async function issueFor(validatedRequest: Parameters<typeof issueIdToken>[1]['validatedRequest']) {
      const { deps, signingKey } = await providerDependencies();
      const idToken = await issueIdToken(deps, {
        idTokenSigningKey: signingKey,
        accessToken: ACCESS_TOKEN,
        subject: SUBJECT,
        authTime: AUTH_TIME,
        nonce: undefined,
        validatedRequest,
        issuedAt: NOW,
        acr: undefined,
        amr: undefined,
      });
      return decodeJwt(idToken ?? '').payload;
    }

    it('should put the sid of the session of the code into the ID Token when a feature identifies the browser sessions', async () => {
      sessionFeatures.list = [identifyingSessions];

      const payload = await issueFor(authorizationCodeRequest({ sessionId: 'session-1' }));

      expect(payload['sid']).toBe(await sessionIdClaimOf('session-1'));
    });

    it('should put the sid of the session into the ID Token of an online refresh token', async () => {
      sessionFeatures.list = [identifyingSessions];

      const payload = await issueFor(refreshTokenRequest({ sessionId: 'session-1', hadOfflineAccess: false }));

      expect(payload['sid']).toBe(await sessionIdClaimOf('session-1'));
    });

    // An offline_access refresh token is bound to no browser session, so it has no session id.
    it('should leave sid out of the ID Token of an offline_access refresh token', async () => {
      sessionFeatures.list = [identifyingSessions];

      const payload = await issueFor(refreshTokenRequest({ hadOfflineAccess: true }));

      expect(payload).not.toHaveProperty('sid');
    });

    it('should leave sid out when no feature identifies the browser sessions', async () => {
      sessionFeatures.list = [defineFeature({ id: 'other' })];

      const payload = await issueFor(authorizationCodeRequest({ sessionId: 'session-1' }));

      expect(payload).not.toHaveProperty('sid');
    });
  });
});
