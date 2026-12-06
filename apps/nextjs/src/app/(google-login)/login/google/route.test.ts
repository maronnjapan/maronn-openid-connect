import { createAuthTransaction, type AuthTransaction } from '@maronn-openid-connect/core';
import { GoogleLoginError, GoogleLoginErrorCode } from '@maronn-openid-connect/google-login';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { buildGoogleSignIn } from '../../../_oidc-provider/features/google-login/sign-in';
import { assembledDependencies, config, stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

/** The cookies the callback sets through cookies() of next/headers, by name. */
const jar = vi.hoisted(() => new Map<string, { value: string; options: unknown }>());

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)?.value } : undefined),
    set: (name: string, value: string, options: unknown) => jar.set(name, { value, options }),
  }),
}));

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test signs in for
// a transaction of its own.

const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };
const providerGoogleLogin = config.googleLogin;

afterEach(() => {
  jar.clear();
  config.googleLogin = providerGoogleLogin;
  vi.restoreAllMocks();
});

/** Store a live code flow transaction under transactionId and return it. */
async function storeTransaction(transactionId: string): Promise<AuthTransaction> {
  const transaction = createAuthTransaction(
    {
      responseType: 'code',
      clientId: 'google-callback-client',
      redirectUri: 'https://rp.example.com/callback',
      redirectUriExplicit: true,
      scope: ['openid'],
    },
    'csrf-1',
  );
  await stores.transactionStore.put('auth_txn:' + transactionId, transaction, 600);
  return transaction;
}

/**
 * Configure Google login, and issue the nonce of a Sign in with Google button
 * for a live transaction under transactionId, as the login page does.
 */
async function signInAtGoogle(transactionId: string): Promise<string> {
  config.googleLogin = { clientId: 'google-client-id' };
  const transaction = await storeTransaction(transactionId);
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

/** The POST of Sign in with Google (redirect mode): the ID token and the double-submitted CSRF token. */
function googleCallback(): Request {
  return requestTo('/login/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'g_csrf_token=g-csrf-1' },
    body: new URLSearchParams({ credential: 'google-id-token', g_csrf_token: 'g-csrf-1' }),
  });
}

describe('POST /login/google', () => {
  it('should answer 404 while config.googleLogin is not set', async () => {
    config.googleLogin = undefined;

    await expect(POST(googleCallback())).rejects.toMatchObject(NOT_FOUND);
  });

  // The verifier, the nonce store and the account resolver are those the
  // google-login feature puts into the dependencies (feature.ts).
  it('should sign in the Google account for the transaction of the nonce the login page issued, and continue to consent', async () => {
    const nonce = await signInAtGoogle('txn-google-1');
    const verify = acceptIdTokens('google-sub-1', nonce);

    const response = await POST(googleCallback());

    const sessionId = jar.get('session_id')?.value ?? '';
    const handedOff = await stores.authSessionStore.get('txn-google-1');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(new URL('/consent?transaction_id=txn-google-1', config.issuer).href);
    expect(verify).toHaveBeenCalledWith('google-id-token', 'google-client-id');
    expect(jar.get('session_id')?.options).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(handedOff).toMatchObject({ sessionId });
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

  it('should end on the error page, without a session, when the verifier rejects the ID token', async () => {
    const nonce = await signInAtGoogle('txn-google-4');
    vi.spyOn(assembledDependencies.googleIdTokenVerifier, 'verify').mockRejectedValue(
      new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, 'The ID token is invalid.'),
    );

    const response = await POST(googleCallback());

    const location = new URL(response.headers.get('Location') ?? '');
    expect(response.status).toBe(303);
    expect(location.pathname).toBe('/oidc-error');
    expect(location.searchParams.get('error')).toBe('invalid_id_token');
    expect(jar.size).toBe(0);
    expect(await stores.authSessionStore.get('txn-google-4')).toBeUndefined();
    // A token that fails the check does not use the nonce up.
    expect(await stores.upstreamLoginStore.find(nonce)).toMatchObject({ transactionId: 'txn-google-4' });
  });
});
