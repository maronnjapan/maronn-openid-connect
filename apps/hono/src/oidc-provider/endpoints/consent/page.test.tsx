/** @jsxImportSource hono/jsx */
import { describe, expect, it, vi } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import {
  CSRF_TOKEN,
  TRANSACTION_ID,
  providerApp,
  storeTransaction,
  transactionCookie,
} from '../../../test-support/screens.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { type ConsentPageParams, createViews, defaultViews } from '../../views.js';
import { renderConsentPage } from './page.js';
import { prepareConsent, submitConsent } from './pipeline.js';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline.js', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline.js')>();
  return { ...actual, prepareConsent: vi.fn(actual.prepareConsent), submitConsent: vi.fn(actual.submitConsent) };
});

/** The provider app with a transaction this browser is in, alice signed in for it unless loggedIn is false. */
async function setUp(loggedIn = true) {
  const db = createEmptyDatabase();
  await storeTransaction(db);
  if (loggedIn) {
    await createProviderStores(db).authSessionStore.set(TRANSACTION_ID, { subject: 'alice', authTime: 1700000000 });
  }
  return { db, app: await providerApp(db) };
}

function consentPost(action: string): Request {
  return formPost(
    '/consent?transaction_id=txn-1',
    { transaction_id: 'txn-1', csrf_token: CSRF_TOKEN, action },
    { Cookie: transactionCookie(), 'Sec-Fetch-Site': 'same-origin' },
  );
}

describe('renderConsentPage', () => {
  it('should render the default consent view', async () => {
    const response = await renderConsentPage(defaultViews, {
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      scopes: ['openid'],
      client: { clientId: 'client-1' },
    });

    expect(response.status).toBe(200);
    expect(response.body).toContain('<ul><li>openid</li></ul>');
  });

  it('should render the consent view of the request context', async () => {
    const views = createViews({
      consentPage: (params: ConsentPageParams) => (
        <form>
          {params.client.clientId}:{params.scopes.join(',')}
        </form>
      ),
    });

    const response = await renderConsentPage(views, {
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      scopes: ['openid', 'email'],
      client: { clientId: 'client-1' },
    });

    expect(response.body).toBe('<form>client-1:openid,email</form>');
  });
});

describe('consentRoute', () => {
  describe('GET /consent', () => {
    it('should render the client, the scopes and the csrf_token of the transaction', async () => {
      const { app } = await setUp();

      const response = await app.request(requestTo('/consent?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } }));
      const html = await response.text();

      expect(response.status).toBe(200);
      expect(html).toContain('<strong>client-1</strong>');
      expect(html).toContain('<ul><li>openid</li><li>profile</li></ul>');
      expect(html).toContain(`<input type="hidden" name="csrf_token" value="${CSRF_TOKEN}"/>`);
    });

    // /consent is the same URL for every transaction: a stored copy would hand
    // the csrf_token of one transaction to another.
    it('should forbid caches from storing the form', async () => {
      const { app } = await setUp();

      const response = await app.request(requestTo('/consent?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } }));

      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('should answer the error page with 400 when the browser is in no transaction', async () => {
      const { app } = await setUp();

      expect((await app.request(requestTo('/consent?transaction_id=txn-1'))).status).toBe(400);
    });
  });

  it('should send the response of a function in place of the form, and of the answer to it', async () => {
    const { app } = await setUp();
    const answer = { kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } } as const;
    vi.mocked(prepareConsent).mockResolvedValueOnce(answer);
    vi.mocked(submitConsent).mockResolvedValueOnce(answer);

    for (const request of [requestTo('/consent?transaction_id=txn-1'), consentPost('approve')]) {
      const response = await app.request(request);

      expect([response.status, response.headers.get('X-Policy'), await response.json()]).toEqual([403, 'closed', { closed: true }]);
    }
  });

  describe('POST /consent', () => {
    // OIDC Core 1.0 §3.1.2.5 / RFC 9207 §2
    it('should redirect to the client with the code and iss and clear the transaction cookie', async () => {
      const { app, db } = await setUp();

      const response = await app.request(consentPost('approve'));
      const [code] = [...db.codes.keys()];

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(
        `https://rp.example.com/callback?code=${code}&state=state-1&iss=https%3A%2F%2Fop.example.com`,
      );
      expect(response.headers.getSetCookie()).toEqual([
        '__Host-oidc_txn=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
      ]);
    });

    // OIDC Core 1.0 §3.1.2.6
    it('should redirect to the client with access_denied when the End-User denies', async () => {
      const { app } = await setUp();

      const response = await app.request(consentPost('deny'));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(
        'https://rp.example.com/callback?error=access_denied&state=state-1&iss=https%3A%2F%2Fop.example.com',
      );
    });

    // OIDC Core 1.0 §3.1.2.4: no decision keeps the browser on the OP.
    it('should answer 400 on the OP for an unknown decision', async () => {
      const { app } = await setUp();

      const response = await app.request(consentPost('later'));

      expect(response.status).toBe(400);
      expect(await response.text()).toContain('<p>Invalid consent decision. Please use the Approve or Deny button.</p>');
    });

    it('should answer 400 on the OP when no End-User signed in for the transaction', async () => {
      const { app } = await setUp(false);

      const response = await app.request(consentPost('approve'));

      expect(response.status).toBe(400);
      expect(await response.text()).toContain('<p>Authentication session not found. Please restart login.</p>');
    });
  });
});
