import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuthTransaction, type AuthTransaction, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { requestTo } from '../../../test-support/context';
import { createDatabase, registerUser } from '../../_oidc-provider/db';
import { config, stores } from '../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test signs in for
// a transaction of its own.

const USER = 'login-submit-user';
const PASSWORD = 'correct-password';

beforeAll(async () => {
  await registerUser(createDatabase(), { sub: USER, password: PASSWORD });
});

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Store a live code flow transaction under transactionId, with csrf_token csrf-1 and the members given. */
async function storeTransaction(transactionId: string, overrides: Partial<AuthTransaction> = {}): Promise<void> {
  const transaction = {
    ...createAuthTransaction(
      {
        responseType: 'code',
        clientId: 'login-submit-client',
        redirectUri: 'https://rp.example.com/callback',
        redirectUriExplicit: true,
        scope: ['openid'],
      },
      'csrf-1',
    ),
    ...overrides,
  };
  await stores.transactionStore.put('auth_txn:' + transactionId, transaction, 600);
}

/**
 * The login form of transactionId with the user's credentials, posted from
 * the OP's own page with the transaction cookie; fields and headers replace
 * the ones of the form and of the request.
 */
function submission(transactionId: string, fields: Record<string, string> = {}, headers: Record<string, string> = {}): Request {
  return requestTo(`/login/submit?transaction_id=${transactionId}`, {
    method: 'POST',
    headers: { Cookie: `__Host-oidc_txn=${transactionId}`, 'Sec-Fetch-Site': 'same-origin', ...headers },
    body: new URLSearchParams({ transaction_id: transactionId, csrf_token: 'csrf-1', username: USER, password: PASSWORD, ...fields }),
  });
}

/** The error and error_description of the OP's error page a response redirects to. */
function errorPageOf(response: Response): { error: string | null; error_description: string | null } {
  const location = new URL(response.headers.get('Location') ?? '');
  return { error: location.searchParams.get('error'), error_description: location.searchParams.get('error_description') };
}

/** Where a response redirects to, from the path on. */
function pathOf(response: Response): string {
  const location = new URL(response.headers.get('Location') ?? '');
  return location.pathname + location.search;
}

/** Construct a password submission with independently selected cookie, URL and hidden references. */
function loginRequest(query: string, cookie: string, hidden: string[]): Request {
  const body = new URLSearchParams({ username: 'alice', password: 'password', csrf_token: 'csrf-1' });
  for (const value of hidden) body.append('transaction_id', value);
  return requestTo('/login/submit' + query, {
    method: 'POST',
    headers: { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin' },
    body,
  });
}

describe('POST', () => {
  it.each([
    ['', '__Host-oidc_txn=txn-1', ['txn-1']],
    ['?transaction_id=txn-2', '__Host-oidc_txn=txn-1', ['txn-1']],
    ['?transaction_id=txn-1&transaction_id=txn-1', '__Host-oidc_txn=txn-1', ['txn-1']],
    ['?transaction_id=txn-1', '', ['txn-1']],
    ['?transaction_id=txn-1', '__Host-oidc_txn=txn-2', ['txn-1']],
    ['?transaction_id=txn-1', '__Host-oidc_txn=txn-1', []],
    ['?transaction_id=txn-1', '__Host-oidc_txn=txn-1', ['txn-2']],
    ['?transaction_id=txn-1', '__Host-oidc_txn=txn-1', ['txn-1', 'txn-1']],
  ] as const)('should reject inconsistent references before reading the store or authenticating (%s, %s, %j)', async (query, cookie, hidden) => {
    const read = vi.spyOn(stores.transactionStore, 'get');
    const authenticate = vi.spyOn(stores.userStore, 'authenticate');

    const response = await POST(loginRequest(query, cookie, [...hidden]));

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('Location')!).searchParams.get('error')).toBe('invalid_transaction_binding');
    expect(read).not.toHaveBeenCalled();
    expect(authenticate).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('should reject an invalid CSRF token before authenticating or updating a transaction', async () => {
    const transaction: AuthTransaction = {
      clientId: 'client-1', redirectUri: 'https://rp.example/callback', redirectUriExplicit: true,
      responseType: 'code', scope: 'openid', csrfToken: 'another-csrf',
      createdAt: Date.now(), expiresAt: Date.now() + 600_000, failedAttempts: 0,
    };
    vi.spyOn(stores.transactionStore, 'get').mockResolvedValue(transaction);
    const save = vi.spyOn(stores.transactionStore, 'put');
    const authenticate = vi.spyOn(stores.userStore, 'authenticate');

    const response = await POST(loginRequest('?transaction_id=txn-1', '__Host-oidc_txn=txn-1', ['txn-1']));

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('Location')!).searchParams.get('error')).toBe('invalid_csrf_token');
    expect(authenticate).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  // The origin is checked from the headers the browser sets, before the form is read.
  it('should send a form posted from another origin to the error page before it reads the form', async () => {
    const request = submission('txn-submit-1', {}, { 'Sec-Fetch-Site': 'cross-site' });
    const formData = vi.spyOn(request, 'formData');

    const response = await POST(request);

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({
      error: 'cross_origin_request',
      error_description: 'This form can only be submitted from the authorization server itself.',
    });
    expect(formData).not.toHaveBeenCalled();
  });

  it('should tell a browser that is in no authorization request so on the error page', async () => {
    const response = await POST(submission('txn-submit-2', {}, { Cookie: 'theme=dark' }));

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({
      error: 'invalid_transaction_binding',
      error_description: 'No authorization request is in progress in this browser. Start again from the application.',
    });
  });

  // OIDC Core 1.0 §3.1.2.3: the authenticated End-User continues to the consent step with an OP session.
  it('should establish the OP session and continue to the consent screen with its cookie', async () => {
    await storeTransaction('txn-submit-3');

    const response = await POST(submission('txn-submit-3'));

    const [cookie = ''] = response.headers.getSetCookie();
    const sessionId = /^session_id=([^;]+); HttpOnly; Secure; SameSite=Lax; Path=\/$/.exec(cookie)?.[1] ?? '';
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('Location') ?? '').origin).toBe(new URL(config.issuer).origin);
    expect(pathOf(response)).toBe('/consent?transaction_id=txn-submit-3');
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: USER });
    expect(await stores.authSessionStore.get('txn-submit-3')).toMatchObject({ subject: USER, sessionId });
  });

  // OIDC Core 1.0 §3.1.2.1: prompt=login asks for a fresh login, so the session the browser is in ends.
  it('should end the OP session of the browser before it establishes a new one for prompt=login', async () => {
    await storeTransaction('txn-submit-4', { prompt: 'login' });
    await stores.browserSessionStore.set('session-before-prompt-login', { subject: USER, authTime: 1 });

    const response = await POST(submission('txn-submit-4', {}, {
      Cookie: '__Host-oidc_txn=txn-submit-4; session_id=session-before-prompt-login',
    }));

    expect(pathOf(response)).toBe('/consent?transaction_id=txn-submit-4');
    expect(await stores.browserSessionStore.get('session-before-prompt-login')).toBeUndefined();
  });

  it('should count a wrong password and send the browser back to the form with the attempts left', async () => {
    await storeTransaction('txn-submit-5');

    const response = await POST(submission('txn-submit-5', { password: 'wrong-password' }));

    expect(response.status).toBe(303);
    expect(pathOf(response)).toBe('/login?transaction_id=txn-submit-5&error=invalid_credentials&remaining=4');
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await stores.transactionStore.get('auth_txn:txn-submit-5')).toMatchObject({ failedAttempts: 1 });
  });

  it('should end the transaction on the error page once the attempts are used up', async () => {
    await storeTransaction('txn-submit-6', { failedAttempts: 4 });

    const response = await POST(submission('txn-submit-6', { password: 'wrong-password' }));

    expect(response.status).toBe(303);
    expect(errorPageOf(response)).toEqual({
      error: 'max_attempts_exceeded',
      error_description: 'Too many login attempts. Start again from the application.',
    });
    expect(await stores.transactionStore.get('auth_txn:txn-submit-6')).toBeNull();
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error before it reads the form when the signing keys cannot be loaded', async () => {
    failToLoadSigningKeys();
    const request = submission('txn-submit-7');
    const formData = vi.spyOn(request, 'formData');

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(formData).not.toHaveBeenCalled();
  });
});
