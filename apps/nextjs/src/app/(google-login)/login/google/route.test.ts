import { createAuthTransaction, type AuthTransaction, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { GoogleLoginError, GoogleLoginErrorCode } from '@maronn-openid-connect/google-login';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { buildGoogleSignIn } from '../../../_oidc-provider/features/google-login/sign-in';
import { assembledDependencies, config, stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test signs in for
// a transaction of its own.

const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };
const providerGoogleLogin = config.googleLogin;

afterEach(() => {
  config.googleLogin = providerGoogleLogin;
  vi.restoreAllMocks();
});

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Store a live code flow transaction under transactionId, with the members given, and return it. */
async function storeTransaction(transactionId: string, overrides: Partial<AuthTransaction> = {}): Promise<AuthTransaction> {
  const transaction = {
    ...createAuthTransaction(
      {
        responseType: 'code',
        clientId: 'google-callback-client',
        redirectUri: 'https://rp.example.com/callback',
        redirectUriExplicit: true,
        scope: ['openid'],
      },
      'csrf-1',
    ),
    ...overrides,
  };
  await stores.transactionStore.put('auth_txn:' + transactionId, transaction, 600);
  return transaction;
}

/**
 * Configure Google login, and issue the nonce of a Sign in with Google button
 * for a live transaction under transactionId (with the members given), as the
 * login page does.
 */
async function signInAtGoogle(transactionId: string, overrides: Partial<AuthTransaction> = {}): Promise<string> {
  config.googleLogin = { clientId: 'google-client-id' };
  const transaction = await storeTransaction(transactionId, overrides);
  const attributes = await buildGoogleSignIn(assembledDependencies, transactionId, transaction);
  return attributes?.['data-nonce'] ?? '';
}

/** Make the ID token verifier of the dependencies accept any token, as the Google account google-sub with the nonce given. */
function acceptIdTokens(googleSub: string, nonce: string) {
  const now = Math.floor(Date.now() / 1000);
  return vi.spyOn(assembledDependencies.googleIdTokenVerifier, 'verify').mockResolvedValue({
    iss: 'https://accounts.google.com',
    aud: 'google-client-id',
    sub: googleSub,
    iat: now,
    exp: now + 3600,
    nonce,
  });
}

/**
 * The POST of Sign in with Google (redirect mode): the ID token and the
 * double-submitted CSRF token, with the g_csrf_token cookie unless cookie
 * gives the Cookie header.
 */
function googleCallback(cookie = 'g_csrf_token=g-csrf-1'): Request {
  return requestTo('/login/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
    body: new URLSearchParams({ credential: 'google-id-token', g_csrf_token: 'g-csrf-1' }),
  });
}

/** The error of the OP's error page a response redirects to. */
function errorPageOf(response: Response): { path: string; error: string | null } {
  const location = new URL(response.headers.get('Location') ?? '');
  return { path: location.pathname, error: location.searchParams.get('error') };
}

describe('POST /login/google', () => {
  // Like the other endpoints of every framework, the callback stops when the signing keys cannot be loaded.
  it.each([
    ['configured', { clientId: 'google-client-id' }],
    ['not configured', undefined],
  ] as const)('should answer 503 server_error before it reads the form when the signing keys cannot be loaded (Google login %s)', async (_, googleLogin) => {
    config.googleLogin = googleLogin;
    failToLoadSigningKeys();
    const request = googleCallback();
    const formData = vi.spyOn(request, 'formData');

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(formData).not.toHaveBeenCalled();
  });

  it('should answer 404 without reading the form while config.googleLogin is not set', async () => {
    config.googleLogin = undefined;
    const request = googleCallback();
    const formData = vi.spyOn(request, 'formData');

    await expect(POST(request)).rejects.toMatchObject(NOT_FOUND);
    expect(formData).not.toHaveBeenCalled();
  });

  // The verifier, the nonce store and the account resolver are those the
  // google-login feature puts into the dependencies (feature.ts).
  // OIDC Core 1.0 §3.1.2.3: the authenticated End-User continues to the consent step with an OP session.
  it('should sign in the Google account for the transaction of the nonce the login page issued, and continue to consent with the session cookie', async () => {
    const nonce = await signInAtGoogle('txn-google-1');
    const verify = acceptIdTokens('google-sub-1', nonce);

    const response = await POST(googleCallback());

    const [cookie = ''] = response.headers.getSetCookie();
    const sessionId = /^session_id=([^;]+); HttpOnly; Secure; SameSite=Lax; Path=\/$/.exec(cookie)?.[1] ?? '';
    const handedOff = await stores.authSessionStore.get('txn-google-1');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(new URL('/consent?transaction_id=txn-google-1', config.issuer).href);
    expect(response.headers.getSetCookie()).toHaveLength(1);
    expect(verify).toHaveBeenCalledWith('google-id-token', 'google-client-id');
    expect(handedOff).toMatchObject({ sessionId });
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: handedOff?.subject });
    // The account resolver provisions the user just in time, keyed by the Google sub.
    expect(await stores.userStore.getClaims(handedOff?.subject ?? '')).toMatchObject({ sub: handedOff?.subject });
    // The nonce is single-use.
    expect(await stores.upstreamLoginStore.find(nonce)).toBeUndefined();
  });

  it('should resolve the same Google account to the same subject on a later sign-in', async () => {
    acceptIdTokens('google-sub-2', await signInAtGoogle('txn-google-2'));
    await POST(googleCallback());
    acceptIdTokens('google-sub-2', await signInAtGoogle('txn-google-3'));

    await POST(googleCallback());

    const first = await stores.authSessionStore.get('txn-google-2');
    const again = await stores.authSessionStore.get('txn-google-3');
    expect(again?.subject).toBe(first?.subject);
  });

  // OIDC Core 1.0 §3.1.2.1: prompt=login asks for a fresh login, so the session the browser is in ends.
  it('should end the OP session of the browser before it establishes a new one for prompt=login', async () => {
    acceptIdTokens('google-sub-5', await signInAtGoogle('txn-google-5', { prompt: 'login' }));
    await stores.browserSessionStore.set('session-before-google-login', { subject: 'someone', authTime: 1 });

    const response = await POST(googleCallback('g_csrf_token=g-csrf-1; session_id=session-before-google-login'));

    const handedOff = await stores.authSessionStore.get('txn-google-5');
    expect(response.status).toBe(302);
    expect(await stores.browserSessionStore.get('session-before-google-login')).toBeUndefined();
    expect(handedOff?.sessionId).not.toBe('session-before-google-login');
  });

  it('should end on the error page, without a session, when the verifier rejects the ID token', async () => {
    const nonce = await signInAtGoogle('txn-google-4');
    vi.spyOn(assembledDependencies.googleIdTokenVerifier, 'verify').mockRejectedValue(
      new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, 'The ID token is invalid.'),
    );

    const response = await POST(googleCallback());

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({ path: '/oidc-error', error: 'invalid_id_token' });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await stores.authSessionStore.get('txn-google-4')).toBeUndefined();
    // A token that fails the check does not use the nonce up.
    expect(await stores.upstreamLoginStore.find(nonce)).toMatchObject({ transactionId: 'txn-google-4' });
  });

  // The double-submitted g_csrf_token is checked before the ID token.
  it('should end on the error page, without checking the ID token, when the browser did not send the g_csrf_token cookie', async () => {
    const nonce = await signInAtGoogle('txn-google-6');
    const verify = acceptIdTokens('google-sub-6', nonce);

    const response = await POST(googleCallback('theme=dark'));

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({ path: '/oidc-error', error: 'csrf_token_missing_in_cookie' });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(verify).not.toHaveBeenCalled();
    expect(await stores.upstreamLoginStore.find(nonce)).toMatchObject({ transactionId: 'txn-google-6' });
  });

  it('should treat a credential that is not text, such as a file part, as missing', async () => {
    const verify = acceptIdTokens('google-sub-7', await signInAtGoogle('txn-google-7'));
    const form = new FormData();
    form.append('credential', new File(['google-id-token'], 'credential.txt'));
    form.append('g_csrf_token', 'g-csrf-1');

    const response = await POST(requestTo('/login/google', { method: 'POST', headers: { Cookie: 'g_csrf_token=g-csrf-1' }, body: form }));

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({ path: '/oidc-error', error: 'missing_credential' });
    expect(verify).not.toHaveBeenCalled();
  });

  it('should end on the error page, without a session, when the transaction of the nonce is gone', async () => {
    acceptIdTokens('google-sub-8', await signInAtGoogle('txn-google-8'));
    await stores.transactionStore.delete('auth_txn:txn-google-8');

    const response = await POST(googleCallback());

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({ path: '/oidc-error', error: 'transaction_not_found' });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await stores.authSessionStore.get('txn-google-8')).toBeUndefined();
  });
});
