import { createAuthTransaction, type AuthTransaction, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { stores } from '../_oidc-provider/provider';
import { RESTRICTED_SCOPE_SUBJECTS } from '../_oidc-provider/scopes';
import ConsentPage from './page';

/** The Cookie header of the request the page renders for, which headers() of next/headers returns. */
const request = vi.hoisted(() => ({ cookie: null as string | null }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(request.cookie === null ? {} : { Cookie: request.cookie }),
}));

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test renders a
// transaction of its own.

const CLIENT_ID = 'consent-page-client';
const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

beforeAll(async () => {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    redirectUris: ['https://rp.example.com/callback'],
    clientName: 'Example RP',
  });
});

afterEach(() => {
  request.cookie = null;
  delete RESTRICTED_SCOPE_SUBJECTS['reports.read'];
  vi.restoreAllMocks();
});

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Store a live code flow transaction of the client for openid profile under transactionId, with csrf_token csrf-1 and the members given. */
async function storeTransaction(transactionId: string, overrides: Partial<AuthTransaction> = {}): Promise<void> {
  const transaction = {
    ...createAuthTransaction(
      {
        responseType: 'code',
        clientId: CLIENT_ID,
        redirectUri: 'https://rp.example.com/callback',
        redirectUriExplicit: true,
        scope: ['openid', 'profile'],
      },
      'csrf-1',
    ),
    ...overrides,
  };
  await stores.transactionStore.put('auth_txn:' + transactionId, transaction, 600);
}

/** Render the consent page for a browser that sends the Cookie header given, at the query given. */
async function renderConsentPage(cookie: string | null, query: Record<string, string | string[]>): Promise<string> {
  request.cookie = cookie;
  return renderToStaticMarkup(await ConsentPage({ searchParams: Promise.resolve(query) }));
}

describe('ConsentPage', () => {
  // OIDC Core 1.0 §3.1.2.4: the End-User decides on the client and the scopes it asks for.
  it('should render the client, the scopes and the form of the transaction the cookie and the URL both name', async () => {
    await storeTransaction('txn-consent-page-1');

    const html = await renderConsentPage('theme=dark; __Host-oidc_txn=txn-consent-page-1', { transaction_id: 'txn-consent-page-1' });

    // OIDC Dynamic Client Registration 1.0 §2: the client asking for the authorization.
    expect(html).toContain('Client <strong>Example RP</strong> is requesting access to the following');
    expect(html).toContain('<ul><li>openid</li><li>profile</li></ul>');
    expect(html).toContain('<form action="/consent/decision?transaction_id=txn-consent-page-1" method="post">');
    expect(html).toContain('<input type="hidden" name="transaction_id" value="txn-consent-page-1"/>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-1"/>');
    expect(html).toContain('<button type="submit" value="approve" name="action">Approve</button>');
    expect(html).toContain('<button type="submit" value="deny" name="action">Deny</button>');
  });

  it.each([
    ['no transaction cookie', null, { transaction_id: 'txn-consent-page-2' }],
    ['a URL without transaction_id', '__Host-oidc_txn=txn-consent-page-2', {}],
    ['a URL that names another transaction', '__Host-oidc_txn=txn-consent-page-2', { transaction_id: 'txn-other' }],
    ['a URL with transaction_id twice', '__Host-oidc_txn=txn-consent-page-2', { transaction_id: ['txn-consent-page-2', 'txn-consent-page-2'] }],
    ['a transaction that is not stored', '__Host-oidc_txn=txn-gone', { transaction_id: 'txn-gone' }],
  ])('should render the not-found screen for %s', async (_name, cookie, query) => {
    await storeTransaction('txn-consent-page-2');

    await expect(renderConsentPage(cookie, query)).rejects.toMatchObject(NOT_FOUND);
  });

  it('should render the not-found screen for a transaction whose expiresAt has passed', async () => {
    await storeTransaction('txn-consent-page-3', { expiresAt: Date.now() - 1000 });

    await expect(renderConsentPage('__Host-oidc_txn=txn-consent-page-3', { transaction_id: 'txn-consent-page-3' })).rejects.toMatchObject(NOT_FOUND);
  });

  // RFC 6749 §3.3: the screen asks only for what the signed-in End-User can be granted.
  it('should list only the scopes the End-User who signed in for the transaction can be granted', async () => {
    RESTRICTED_SCOPE_SUBJECTS['reports.read'] = ['bob'];
    await storeTransaction('txn-consent-page-4', { scope: 'openid reports.read' });
    await stores.authSessionStore.set('txn-consent-page-4', { subject: 'alice', authTime: Math.floor(Date.now() / 1000) - 30 });

    const html = await renderConsentPage('__Host-oidc_txn=txn-consent-page-4', { transaction_id: 'txn-consent-page-4' });

    expect(html).toContain('<ul><li>openid</li></ul>');
  });

  // Like the Route Handlers, which answer 503, the page stops when the signing keys cannot be loaded.
  it('should render the error screen before it reads the transaction when the signing keys cannot be loaded', async () => {
    failToLoadSigningKeys();
    const read = vi.spyOn(stores.transactionStore, 'get');

    const html = await renderConsentPage('__Host-oidc_txn=txn-consent-page-5', { transaction_id: 'txn-consent-page-5' });

    expect(html).toBe('<main><h1>Error</h1><p>server_error</p><p>Failed to load signing key</p></main>');
    expect(read).not.toHaveBeenCalled();
  });
});
