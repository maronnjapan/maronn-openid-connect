import type { GoogleIdTokenPayload, GoogleIdTokenVerifier } from '@maronn-openid-connect/google-login';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, requestTo } from '../../../../../test-support/context.js';
import { storeTransaction } from '../../../../../test-support/extensions.js';
import type { GoogleLoginConfig } from '../../config.js';
import type { GoogleCallbackSubmission } from './outcome.js';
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

const googleLogin: GoogleLoginConfig = { clientId: 'google-client-id' };

/** What Google posts to the callback in redirect mode: the ID token and the g_csrf_token of the cookie. */
const SUBMISSION: GoogleCallbackSubmission = { credential: 'google-id-token', csrfToken: 'csrf-1' };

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

/** The dependencies of the Google callback, with nonce-1 issued for transactionId. */
async function callbackDependencies(input: { transactionId?: string } = {}) {
  const provider = await providerDependencies({
    options: { config: { googleLogin }, googleIdTokenVerifier: verifier },
  });
  await provider.deps.googleLoginNonceStore.put(
    'google_login_nonce:nonce-1',
    { transactionId: input.transactionId ?? 'txn-1', expiresAt: NOW * 1000 + 600_000 },
    600,
  );
  return provider;
}

/** The Google callback POST from a browser that sends cookie (the g_csrf_token cookie by default). */
function callback(cookie = 'g_csrf_token=csrf-1'): Request {
  return requestTo('/login/google', { method: 'POST', headers: { Cookie: cookie } });
}

describe('completeGoogleLogin', () => {
  // OIDC Core 1.0 §3.1.2.3: the OP session is established exactly as for a password login.
  it('should establish the browser session and hand the subject off to the consent step', async () => {
    const { deps, stores, db } = await callbackDependencies();
    await storeTransaction(stores, 'txn-1');

    const outcome = await completeGoogleLogin(deps, googleLogin, callback(), SUBMISSION);

    const [[sessionId, session]] = [...db.browserSessions.entries()];
    const [subject] = [...db.users.keys()];
    expect(outcome).toEqual({
      kind: 'authenticated',
      transactionId: 'txn-1',
      cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
    });
    expect(session).toEqual({ subject, authTime: NOW });
    expect(await stores.authSessionStore.get('txn-1')).toEqual({ subject, authTime: NOW, sessionId });
  });

  it('should report the error of the callback check and establish no session', async () => {
    const { deps, stores, db } = await callbackDependencies();
    await storeTransaction(stores, 'txn-1');

    const outcome = await completeGoogleLogin(deps, googleLogin, callback(''), SUBMISSION);

    expect(outcome).toEqual({
      kind: 'error',
      code: 'csrf_token_missing_in_cookie',
      error: 'csrf_token_missing_in_cookie',
      errorDescription: 'No CSRF token in Cookie.',
      statusCode: 400,
    });
    expect(db.browserSessions.size).toBe(0);
  });

  it('should report an error when the transaction of the nonce is gone', async () => {
    const { deps, db } = await callbackDependencies({ transactionId: 'txn-gone' });

    const outcome = await completeGoogleLogin(deps, googleLogin, callback(), SUBMISSION);

    expect(outcome).toEqual({
      kind: 'error',
      code: 'transaction_not_found',
      error: 'Auth transaction not found. The session may have expired.',
      statusCode: 400,
    });
    expect(db.browserSessions.size).toBe(0);
  });

  // OIDC Core 1.0 §3.1.2.1: prompt=login asks for a fresh login, so the existing session is discarded.
  it('should discard the existing browser session for prompt=login', async () => {
    const { deps, stores, db } = await callbackDependencies();
    await storeTransaction(stores, 'txn-1', { prompt: 'login' });
    await stores.browserSessionStore.set('old-session', { subject: 'bob', authTime: NOW - 3600 });

    await completeGoogleLogin(deps, googleLogin, callback('g_csrf_token=csrf-1; session_id=old-session'), SUBMISSION);

    expect(db.browserSessions.has('old-session')).toBe(false);
    expect(db.browserSessions.size).toBe(1);
  });
});
