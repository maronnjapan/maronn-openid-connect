import { createAuthTransaction, type AuthTransaction, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { config, stores } from '../_oidc-provider/provider';
import LoginPage from './page';

/** The Cookie header of the request the page renders for, which headers() of next/headers returns. */
const request = vi.hoisted(() => ({ cookie: null as string | null }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(request.cookie === null ? {} : { Cookie: request.cookie }),
}));

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test renders a
// transaction of its own.

const CLIENT_ID = 'login-page-client';
const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };
const providerGoogleLogin = config.googleLogin;

beforeAll(async () => {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    redirectUris: ['https://rp.example.com/callback'],
    clientName: 'Example RP',
  });
});

afterEach(() => {
  request.cookie = null;
  config.googleLogin = providerGoogleLogin;
  vi.restoreAllMocks();
});

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Store a live code flow transaction of the client under transactionId, with csrf_token csrf-1 and the members given. */
async function storeTransaction(transactionId: string, overrides: Partial<AuthTransaction> = {}): Promise<void> {
  const transaction = {
    ...createAuthTransaction(
      {
        responseType: 'code',
        clientId: CLIENT_ID,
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

/** Render the login page for a browser that sends the Cookie header given, at the query given. */
async function renderLoginPage(cookie: string | null, query: Record<string, string | string[]>): Promise<string> {
  request.cookie = cookie;
  return renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(query) }));
}

describe('LoginPage', () => {
  it('should render the form of the transaction the cookie and the URL both name', async () => {
    await storeTransaction('txn-page-1', { loginHint: 'alice' });

    const html = await renderLoginPage('theme=dark; __Host-oidc_txn=txn-page-1', { transaction_id: 'txn-page-1' });

    expect(html).toContain('<form action="/login/submit?transaction_id=txn-page-1" method="post">');
    expect(html).toContain('<input type="hidden" name="transaction_id" value="txn-page-1"/>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-1"/>');
    // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the username.
    expect(html).toContain('<input type="text" id="username" required="" name="username" value="alice"/>');
    // OIDC Dynamic Client Registration 1.0 §2: the client asking for the authorization.
    expect(html).toContain('Sign in to continue to <strong>Example RP</strong>.');
  });

  it.each([
    ['no transaction cookie', null, { transaction_id: 'txn-page-2' }],
    ['a URL without transaction_id', '__Host-oidc_txn=txn-page-2', {}],
    ['a URL that names another transaction', '__Host-oidc_txn=txn-page-2', { transaction_id: 'txn-other' }],
    ['a URL with transaction_id twice', '__Host-oidc_txn=txn-page-2', { transaction_id: ['txn-page-2', 'txn-page-2'] }],
    ['a transaction that is not stored', '__Host-oidc_txn=txn-gone', { transaction_id: 'txn-gone' }],
  ])('should render the not-found screen for %s', async (_name, cookie, query) => {
    await storeTransaction('txn-page-2');

    await expect(renderLoginPage(cookie, query)).rejects.toMatchObject(NOT_FOUND);
  });

  it('should show the attempts left when the form comes back after wrong credentials', async () => {
    await storeTransaction('txn-page-3');

    const html = await renderLoginPage('__Host-oidc_txn=txn-page-3', {
      transaction_id: 'txn-page-3',
      error: 'invalid_credentials',
      remaining: '4',
    });

    expect(html).toContain('<p role="alert" style="color:red">Invalid credentials. Attempts remaining: 4</p>');
  });

  it('should render no other login method while no feature describes one', async () => {
    await storeTransaction('txn-page-4');

    const html = await renderLoginPage('__Host-oidc_txn=txn-page-4', { transaction_id: 'txn-page-4' });

    expect(html).toMatch(/<\/form><\/main>$/);
  });

  // The google-login feature describes its button for the transaction, and the page renders it below the form.
  it('should render the Sign in with Google button below the form once config.googleLogin is set', async () => {
    config.googleLogin = { clientId: 'google-client-id' };
    await storeTransaction('txn-page-5');

    const html = await renderLoginPage('__Host-oidc_txn=txn-page-5', { transaction_id: 'txn-page-5' });

    const nonce = /data-nonce="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(html).toContain('</form><div><section aria-label="Sign in with Google"><div id="g_id_onload" data-client_id="google-client-id"');
    expect(await stores.upstreamLoginStore.find(nonce)).toMatchObject({ provider: 'google', transactionId: 'txn-page-5' });
  });

  // Like the Route Handlers, which answer 503, the page stops when the signing keys cannot be loaded.
  it('should render the error screen before it reads the transaction when the signing keys cannot be loaded', async () => {
    failToLoadSigningKeys();
    const read = vi.spyOn(stores.transactionStore, 'get');

    const html = await renderLoginPage('__Host-oidc_txn=txn-page-6', { transaction_id: 'txn-page-6' });

    expect(html).toBe('<main><h1>Error</h1><p>server_error</p><p>Failed to load signing key</p></main>');
    expect(read).not.toHaveBeenCalled();
  });
});
