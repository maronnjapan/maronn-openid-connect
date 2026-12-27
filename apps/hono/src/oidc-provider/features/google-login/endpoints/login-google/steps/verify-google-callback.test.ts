import {
  GoogleLoginError,
  GoogleLoginErrorCode,
  type GoogleAccountResolver,
  type GoogleIdTokenPayload,
  type GoogleIdTokenVerifier,
} from '@maronn-openid-connect/google-login';
import { describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../../../test-support/context.js';
import type { GoogleLoginConfig } from '../../../config.js';
import type { GoogleLoginCallbackInput } from '../outcome.js';
import { verifyGoogleLoginCallback } from './verify-google-callback.js';

const googleLogin: GoogleLoginConfig = { clientId: 'google-client-id' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function account(overrides: Partial<GoogleIdTokenPayload> = {}): GoogleIdTokenPayload {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'https://accounts.google.com',
    aud: 'google-client-id',
    sub: 'google-sub-1',
    iat: now,
    exp: now + 3600,
    nonce: 'nonce-1',
    email: 'alice@gmail.com',
    email_verified: true,
    name: 'Alice',
    ...overrides,
  };
}

/** A verifier standing in for google-auth-library: it accepts every token and returns payload. */
function fakeVerifier(payload: GoogleIdTokenPayload = account()) {
  return { verify: vi.fn<GoogleIdTokenVerifier['verify']>(async () => payload) };
}

/**
 * The values of the Google callback POST (redirect mode: credential and
 * g_csrf_token in the body, g_csrf_token in a cookie), with nonce-1 issued
 * for txn-1.
 */
async function callback(input: {
  verifier?: GoogleIdTokenVerifier;
  accountResolver?: GoogleAccountResolver;
  fields?: Record<string, string>;
  cookie?: string;
} = {}) {
  const provider = await providerDependencies({
    options: {
      googleIdTokenVerifier: input.verifier ?? fakeVerifier(),
      ...(input.accountResolver ? { googleAccountResolver: input.accountResolver } : {}),
    },
  });
  await provider.deps.googleLoginNonceStore.put(
    'google_login_nonce:nonce-1',
    { transactionId: 'txn-1', expiresAt: Date.now() + 600_000 },
    600,
  );
  const request: GoogleLoginCallbackInput = {
    cookie: input.cookie ?? 'g_csrf_token=csrf-1',
    params: input.fields ?? { credential: 'google-id-token', g_csrf_token: 'csrf-1' },
    request: { cookie: input.cookie ?? 'g_csrf_token=csrf-1' },
  };
  return { ...provider, request };
}

describe('verifyGoogleLoginCallback', () => {
  it('should return the transaction of the nonce and a user provisioned for the account, logged in with google', async () => {
    const verifier = fakeVerifier();
    const { deps, request, db } = await callback({ verifier });

    const verified = await verifyGoogleLoginCallback(deps, request, googleLogin);

    expect(verified).toEqual({
      transactionId: 'txn-1',
      user: { method: 'google', subject: expect.stringMatching(UUID), amr: [] },
    });
    const { subject } = (verified as { user: { subject: string } }).user;
    expect(db.users.get(subject)).toEqual({
      claims: { sub: subject, name: 'Alice', email: 'alice@gmail.com', email_verified: true },
    });
    expect(verifier.verify.mock.calls).toEqual([['google-id-token', 'google-client-id']]);
  });

  // The nonce is single-use: replaying the same ID token finds no login attempt.
  it('should use the nonce up, so a replayed ID token is refused with login_nonce_not_found', async () => {
    const { deps, request } = await callback();

    await verifyGoogleLoginCallback(deps, request, googleLogin);
    const replay = await verifyGoogleLoginCallback(deps, request, googleLogin);

    expect(replay).toEqual({
      kind: 'error',
      error: 'login_nonce_not_found',
      errorDescription:
        'Google login attempt not found. The login page may have expired or the credential was already used.',
      statusCode: 400,
    });
  });

  // Double Submit Cookie, checked before the ID token is looked at.
  it('should refuse a callback without the g_csrf_token cookie before verifying the ID token', async () => {
    const verifier = fakeVerifier();
    const { deps, request } = await callback({ verifier, cookie: 'other=1' });

    expect(await verifyGoogleLoginCallback(deps, request, googleLogin)).toEqual({
      kind: 'error',
      error: 'csrf_token_missing_in_cookie',
      errorDescription: 'No CSRF token in Cookie.',
      statusCode: 400,
    });
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it('should answer an ID token the verifier rejects with invalid_id_token and 401', async () => {
    const verifier = {
      verify: vi.fn(async (): Promise<GoogleIdTokenPayload> => {
        throw new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, 'Token used too late');
      }),
    };
    const { deps, request } = await callback({ verifier });

    expect(await verifyGoogleLoginCallback(deps, request, googleLogin)).toEqual({
      kind: 'error',
      error: 'invalid_id_token',
      errorDescription: 'Token used too late',
      statusCode: 401,
    });
  });

  it('should refuse an account outside the configured hosted domain with 403', async () => {
    const { deps, request } = await callback();

    expect(await verifyGoogleLoginCallback(deps, request, { ...googleLogin, hostedDomain: 'example.com' })).toEqual({
      kind: 'error',
      error: 'invalid_hosted_domain',
      errorDescription: 'ID token hd does not match the allowed hosted domain',
      statusCode: 403,
    });
  });

  it('should refuse an unverified email with 403 when requireVerifiedEmail is set', async () => {
    const { deps, request } = await callback({ verifier: fakeVerifier(account({ email_verified: false })) });

    expect(await verifyGoogleLoginCallback(deps, request, { ...googleLogin, requireVerifiedEmail: true })).toEqual({
      kind: 'error',
      error: 'email_not_verified',
      errorDescription: 'ID token email is not verified',
      statusCode: 403,
    });
  });

  it('should refuse an account the injected resolver links to no user with account_not_linked', async () => {
    const { deps, request } = await callback({ accountResolver: { resolveSubject: async () => null } });

    expect(await verifyGoogleLoginCallback(deps, request, googleLogin)).toEqual({
      kind: 'error',
      error: 'account_not_linked',
      errorDescription: 'This Google account is not linked to a user of this provider.',
      statusCode: 403,
    });
  });

  it('should let a failure that is not a GoogleLoginError propagate', async () => {
    const outage = new Error('verifier crashed');
    const verifier = {
      verify: vi.fn(async (): Promise<GoogleIdTokenPayload> => {
        throw outage;
      }),
    };
    const { deps, request } = await callback({ verifier });

    await expect(verifyGoogleLoginCallback(deps, request, googleLogin)).rejects.toBe(outage);
  });
});
