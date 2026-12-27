import type { GoogleIdTokenPayload, GoogleIdTokenVerifier } from '@maronn-openid-connect/google-login';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../../test-support/context.js';
import { storeTransaction } from '../../../../../test-support/extensions.js';
import { totpLogin } from '../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../app.js';
import { buildClearedTransactionCookie } from '../../../../cookies.js';
import { passwordLogin } from '../../../../endpoints/login/password-login.js';
import type { LoginPolicyInput } from '../../../../login-policy.js';
import type { LoginProgress, LoginTransaction } from '../../../../login-progress.js';
import type { GoogleLoginCallbackInput } from './outcome.js';
import { completeGoogleLogin } from './pipeline.js';

/** 2026-01-01T00:00:00Z: every test runs on this clock. */
const NOW = Date.UTC(2026, 0, 1) / 1000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

const verifier: GoogleIdTokenVerifier = {
  async verify(): Promise<GoogleIdTokenPayload> {
    return {
      iss: 'https://accounts.google.com',
      aud: 'google-client-id',
      sub: 'google-sub-1',
      iat: NOW,
      exp: NOW + 3600,
      nonce: 'nonce-1',
    };
  },
};

/**
 * The dependencies of a provider with Google login configured (unless
 * googleLogin is false) and nonce-1 issued for transactionId, and the values
 * of the Google callback POST as the mapper takes them out of the request.
 */
async function callback(
  input: {
    googleLogin?: boolean;
    cookie?: string;
    transactionId?: string;
    options?: Partial<OidcProviderOptions>;
  } = {},
) {
  const provider = await providerDependencies({
    options: {
      config: input.googleLogin === false ? {} : { googleLogin: { clientId: 'google-client-id' } },
      googleIdTokenVerifier: verifier,
      ...input.options,
    },
  });
  await provider.deps.googleLoginNonceStore.put(
    'google_login_nonce:nonce-1',
    { transactionId: input.transactionId ?? 'txn-1', expiresAt: NOW * 1000 + 600_000 },
    600,
  );
  const request: GoogleLoginCallbackInput = {
    cookie: input.cookie ?? 'g_csrf_token=csrf-1',
    params: { credential: 'google-id-token', g_csrf_token: 'csrf-1' },
    request: { cookie: input.cookie ?? 'g_csrf_token=csrf-1' },
  };
  return { ...provider, request };
}

describe('completeGoogleLogin', () => {
  it('should report not_configured while config.googleLogin is not set', async () => {
    const { deps, request } = await callback({ googleLogin: false });

    expect(await completeGoogleLogin(deps, request)).toEqual({ kind: 'not_configured' });
  });

  // OIDC Core 1.0 §3.1.2.3: the OP session is established exactly as for a password login.
  it('should establish the browser session and hand the subject off to the consent step', async () => {
    const { deps, request, stores, db } = await callback();
    await storeTransaction(stores, 'txn-1');

    const outcome = await completeGoogleLogin(deps, request);

    const [[sessionId, session]] = [...db.browserSessions.entries()];
    const [subject] = [...db.users.keys()];
    expect(outcome).toEqual({
      kind: 'authenticated',
      transactionId: 'txn-1',
      cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
    });
    // RFC 8176 §2 has no value for a login at another provider, so amr is empty.
    expect(session).toEqual({ subject, authTime: NOW, loginMethods: [{ method: 'google', amr: [], time: NOW }] });
    expect(await stores.authSessionStore.get('txn-1')).toEqual({ subject, authTime: NOW, sessionId });
  });

  // A screen of the OP (/device, /ciba) asked for the login, so there is no client to consent to.
  it('should go back to the screen that asked for the login, without a consent step', async () => {
    const { deps, request, stores, db } = await callback();
    await storeTransaction(stores, 'txn-1', { returnTo: '/ciba' });

    const outcome = await completeGoogleLogin(deps, request);

    const [sessionId = ''] = [...db.browserSessions.keys()];
    expect(outcome).toEqual({
      kind: 'returned',
      location: 'https://op.example.com/ciba',
      cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`, buildClearedTransactionCookie()],
    });
    expect([db.authSessions.size, db.transactions.size]).toEqual([0, 0]);
  });

  it('should report the error of the callback check and establish no session', async () => {
    const { deps, request, stores, db } = await callback({ cookie: '' });
    await storeTransaction(stores, 'txn-1');

    const outcome = await completeGoogleLogin(deps, request);

    expect(outcome).toEqual({
      kind: 'error',
      error: 'csrf_token_missing_in_cookie',
      errorDescription: 'No CSRF token in Cookie.',
      statusCode: 400,
    });
    expect(db.browserSessions.size).toBe(0);
  });

  it('should report an error when the transaction of the nonce is gone', async () => {
    const { deps, request, db } = await callback({ transactionId: 'txn-gone' });

    const outcome = await completeGoogleLogin(deps, request);

    expect(outcome).toEqual({
      kind: 'error',
      error: 'Auth transaction not found. The session may have expired.',
      statusCode: 400,
    });
    expect(db.browserSessions.size).toBe(0);
  });

  // OIDC Core 1.0 §3.1.2.1: prompt=login asks for a fresh login, so the existing session is discarded.
  it('should discard the existing browser session for prompt=login', async () => {
    const { deps, request, stores, db } = await callback({ cookie: 'g_csrf_token=csrf-1; session_id=old-session' });
    await storeTransaction(stores, 'txn-1', { prompt: 'login' });
    await stores.browserSessionStore.set('old-session', { subject: 'bob', authTime: NOW - 3600 });

    await completeGoogleLogin(deps, request);

    expect(db.browserSessions.has('old-session')).toBe(false);
    expect(db.browserSessions.size).toBe(1);
  });

  // The loginPolicy decides after a Google login too, as after every other method.
  describe('With a loginPolicy', () => {
    const google = { method: 'google', amr: [], time: NOW };

    /** A provider that asks for the methods of next after the first one. */
    async function callbackWithPolicy(next: string[], loginProgress?: LoginProgress) {
      const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ next }));
      const provider = await callback({
        options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy },
      });
      await storeTransaction(provider.stores, 'txn-1', { loginProgress } as Partial<LoginTransaction>);
      return { ...provider, loginPolicy };
    }

    it('should ask for the methods the policy names and establish no session yet', async () => {
      const { deps, request, db, loginPolicy } = await callbackWithPolicy(['totp']);

      const outcome = await completeGoogleLogin(deps, request);
      const [subject = ''] = [...db.users.keys()];

      expect(outcome).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(loginPolicy.mock.calls).toMatchObject([
        [{ subject, completed: [google], request: { cookie: 'g_csrf_token=csrf-1' } }],
      ]);
      expect(db.transactions.get('auth_txn:txn-1')?.value).toMatchObject({
        loginProgress: { subject, completed: [google], next: ['totp'] },
      });
      expect(db.browserSessions.size).toBe(0);
    });

    it('should go back to the login page when the login waits for another method', async () => {
      const password = { method: 'password', amr: ['pwd'], time: NOW - 30 };
      const { deps, request, db, loginPolicy } = await callbackWithPolicy(['totp'], {
        subject: 'alice',
        completed: [password],
        next: ['totp'],
      });

      expect(await completeGoogleLogin(deps, request)).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(loginPolicy).not.toHaveBeenCalled();
      expect(db.transactions.get('auth_txn:txn-1')?.value).toMatchObject({
        loginProgress: { subject: 'alice', completed: [password], next: ['totp'] },
      });
    });
  });
});
