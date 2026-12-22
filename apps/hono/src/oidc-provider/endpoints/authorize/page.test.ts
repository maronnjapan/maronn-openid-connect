import { raw } from 'hono/html';
import { describe, expect, it, vi } from 'vitest';
import {
  authorizationParams,
  authorizePath,
  CLIENT_ID,
  registerTestClient,
  signIn,
  SUBJECT,
} from '../../../test-support/authorize.js';
import { createTestApp, requestTo, TEST_ISSUER } from '../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import type { OidcProviderOptions } from '../../app.js';
import { createClientKeyResolver, createClientResolver } from '../../db/memory/clients.js';
import { createEmptyDatabase, type MemoryDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import type { ProviderSessionResolver } from '../../session.js';

/** session_state as the session-management feature of this app makes it (OpenID Connect Session Management 1.0 §2). */
const SESSION_STATE = /^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/;
/** The browser state cookie the session-management feature sets with session_state (Session Management 1.0 §3.2). */
const BROWSER_STATE_COOKIE = /^oidc_browser_state=[A-Za-z0-9_-]{43}; Secure; SameSite=None; Path=\/$/;

/**
 * The provider app on the database, with an error view that prints what it
 * was given, so the page's choice of status, error and description is visible.
 */
async function providerApp(db: MemoryDatabase, options: Partial<OidcProviderOptions> = {}) {
  return createTestApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: createProviderStores(db),
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    views: {
      errorPage: (params) => raw(`error-page ${params.statusCode} ${params.error}: ${params.errorDescription}`),
    },
    ...options,
    config: { issuer: TEST_ISSUER },
  });
}

async function databaseWithClient(): Promise<MemoryDatabase> {
  const db = createEmptyDatabase();
  await registerTestClient(db);
  return db;
}

function transactionCookieOf(db: MemoryDatabase): string {
  const [key] = [...db.transactions.keys()];
  return `__Host-oidc_txn=${key?.slice('auth_txn:'.length)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`;
}

describe('authorizeRoute', () => {
  describe('Screens of the OP', () => {
    it('should redirect to the login screen of the issuer with the transaction cookie', async () => {
      const db = await databaseWithClient();
      const app = await providerApp(db);

      const response = await app.request(requestTo(authorizePath(authorizationParams())));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`https://op.example.com/login?transaction_id=${(response.headers.get('Set-Cookie') ?? '').split(';')[0]?.split('=')[1]}`);
      expect(response.headers.getSetCookie()).toEqual([transactionCookieOf(db)]);
    });

    // RFC 9700 §2.1 / OIDC Discovery 1.0 §3: the screen URL comes from the
    // configured issuer, so the Host the sender chose cannot pick the origin.
    it('should build the screen URL on the issuer rather than on the host of the request', async () => {
      const app = await providerApp(await databaseWithClient());
      const query = new URLSearchParams(authorizationParams()).toString();

      const response = await app.request(new Request('https://attacker.example.net/authorize?' + query));

      expect(response.headers.get('Location')).toBe(`https://op.example.com/login?transaction_id=${(response.headers.get('Set-Cookie') ?? '').split(';')[0]?.split('=')[1]}`);
    });

    // OIDC Core 1.0 §3.1.2.1: the authorization endpoint MUST support POST.
    it('should accept the authorization request as a form POST', async () => {
      const app = await providerApp(await databaseWithClient());

      const response = await app.request(
        requestTo('/authorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(authorizationParams()).toString(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`https://op.example.com/login?transaction_id=${(response.headers.get('Set-Cookie') ?? '').split(';')[0]?.split('=')[1]}`);
    });

    it('should redirect to the consent screen with the transaction cookie when the signed-in End-User has not consented', async () => {
      const db = await databaseWithClient();
      const cookie = await signIn(createProviderStores(db));
      const app = await providerApp(db);

      const response = await app.request(requestTo(authorizePath(authorizationParams()), { headers: { Cookie: cookie } }));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`https://op.example.com/consent?transaction_id=${(response.headers.get('Set-Cookie') ?? '').split(';')[0]?.split('=')[1]}`);
      expect(response.headers.getSetCookie()).toEqual([transactionCookieOf(db)]);
    });
  });

  // The session resolver takes the values of the request the edge read for it, never the request itself.
  describe('Session resolver', () => {
    it('should hand the Cookie header of the request to the sessionResolver passed in', async () => {
      const db = await databaseWithClient();
      const resolve = vi.fn<ProviderSessionResolver['resolve']>(async () => null);
      const app = await providerApp(db, { sessionResolver: { resolve } });

      await app.request(requestTo(authorizePath(authorizationParams()), { headers: { Cookie: 'app_session=abc' } }));

      expect(resolve).toHaveBeenCalledWith({ cookie: 'app_session=abc' });
    });

    it('should hand over a null cookie for a request without a Cookie header', async () => {
      const db = await databaseWithClient();
      const resolve = vi.fn<ProviderSessionResolver['resolve']>(async () => null);
      const app = await providerApp(db, { sessionResolver: { resolve } });

      await app.request(requestTo(authorizePath(authorizationParams())));

      expect(resolve).toHaveBeenCalledWith({ cookie: null });
    });

    it('should add what customSessionRequestInputOf takes out of the request', async () => {
      const db = await databaseWithClient();
      const resolve = vi.fn<ProviderSessionResolver['resolve']>(async () => null);
      const app = await providerApp(db, {
        sessionResolver: { resolve },
        customSessionRequestInputOf: (request) => ({ forwardedUser: request.headers.get('X-Forwarded-User') }),
      });

      await app.request(
        requestTo(authorizePath(authorizationParams()), {
          headers: { Cookie: 'app_session=abc', 'X-Forwarded-User': 'alice' },
        }),
      );

      expect(resolve).toHaveBeenCalledWith({ forwardedUser: 'alice', cookie: 'app_session=abc' });
    });

    it('should sign the End-User in with the session the sessionResolver returns', async () => {
      const db = await databaseWithClient();
      const app = await providerApp(db, {
        sessionResolver: { resolve: async () => ({ subject: SUBJECT, authTime: Math.floor(Date.now() / 1000) - 10 }) },
      });

      const response = await app.request(requestTo(authorizePath(authorizationParams())));

      expect(response.status).toBe(302);
      expect(new URL(response.headers.get('Location') ?? '').pathname).toBe('/consent');
    });
  });

  describe('Authorization response', () => {
    it('should redirect the browser back to the client with the authorization code', async () => {
      const db = await databaseWithClient();
      const stores = createProviderStores(db);
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const app = await providerApp(db);

      const response = await app.request(requestTo(authorizePath(authorizationParams()), { headers: { Cookie: cookie } }));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(`${location.origin}${location.pathname}`).toBe('https://rp.example.com/callback');
      // OpenID Connect Session Management 1.0 §2: session_state comes with the code.
      expect(Object.fromEntries(location.searchParams)).toEqual({
        session_state: expect.stringMatching(SESSION_STATE),
        code: [...db.codes.keys()][0],
        state: 'state-1',
        iss: 'https://op.example.com',
      });
    });

    // OpenID Connect Session Management 1.0 §3.2: the iframe compares session_state with the browser state cookie.
    it('should set the browser state cookie on the redirect back to the client', async () => {
      const db = await databaseWithClient();
      const stores = createProviderStores(db);
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const app = await providerApp(db);

      const response = await app.request(requestTo(authorizePath(authorizationParams()), { headers: { Cookie: cookie } }));

      expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(BROWSER_STATE_COOKIE)]);
    });
  });

  // OAuth 2.0 Form Post Response Mode §2 / Appendix A
  describe('Form post response', () => {
    it('should answer response_mode=form_post with the form that posts the code to the client', async () => {
      const db = await databaseWithClient();
      const stores = createProviderStores(db);
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const app = await providerApp(db);

      const response = await app.request(
        requestTo(authorizePath(authorizationParams({ response_mode: 'form_post' })), { headers: { Cookie: cookie } }),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('Location')).toBe(null);
      expect(response.headers.get('Cache-Control')).toBe('no-cache, no-store');
      expect(response.headers.get('Pragma')).toBe('no-cache');
      expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(BROWSER_STATE_COOKIE)]);
      const body = await response.text();
      // OpenID Connect Session Management 1.0 §2: session_state is posted with the code.
      expect(body).toMatch(
        /<form method="post" action="https:\/\/rp\.example\.com\/callback"><input type="hidden" name="session_state" value="[0-9a-f]{64}\.[A-Za-z0-9_-]{22}"\/>/,
      );
      expect(body).toContain(
        `<input type="hidden" name="code" value="${[...db.codes.keys()][0]}"/>` +
          '<input type="hidden" name="state" value="state-1"/>' +
          '<input type="hidden" name="iss" value="https://op.example.com"/>',
      );
    });
  });

  describe('Errors', () => {
    it('should answer a request without client_id with 400 and the OAuth error JSON', async () => {
      const app = await providerApp(await databaseWithClient());

      const response = await app.request(requestTo('/authorize?response_type=code&scope=openid'));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'invalid_request',
        error_description: 'Missing required parameter: client_id',
      });
    });

    // OIDC Core 1.0 §3.1.2.2: an error that cannot be redirected is shown on the OP.
    it('should show the error page of the OP with 400 for an unknown client_id', async () => {
      const app = await providerApp(await databaseWithClient());

      const response = await app.request(requestTo(authorizePath(authorizationParams({ client_id: 'unknown-client' }))));

      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(await response.text()).toBe('error-page 400 invalid_request: Unknown client_id');
    });

    it('should answer an unknown client_id with the OAuth error JSON when the caller accepts application/json', async () => {
      const app = await providerApp(await databaseWithClient());

      const response = await app.request(
        requestTo(authorizePath(authorizationParams({ client_id: 'unknown-client' })), {
          headers: { Accept: 'application/json' },
        }),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_request', error_description: 'Unknown client_id' });
    });

    it('should answer an unexpected failure with 500 and server_error JSON', async () => {
      const clientResolver = {
        async findClient(): Promise<null> {
          throw new Error('client database is unavailable');
        },
      };
      const app = await providerApp(await databaseWithClient(), { clientResolver });

      const response = await app.request(requestTo(authorizePath(authorizationParams())));

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'server_error' });
    });
  });
});
