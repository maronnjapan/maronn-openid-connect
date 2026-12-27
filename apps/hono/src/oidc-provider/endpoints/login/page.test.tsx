/** @jsxImportSource hono/jsx */
import { describe, expect, it, vi } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { passkeyLogin, passkeyLoginView, totpLogin } from '../../../test-support/login-methods.js';
import {
  CSRF_TOKEN,
  providerApp,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../test-support/screens.js';
import type { OidcProviderOptions } from '../../app.js';
import { createProviderConfig } from '../../config.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { registerUser } from '../../db/memory/users.js';
import type { LoginTransaction } from '../../login-progress.js';
import { createViews, defaultViews, type LoginPageParams } from '../../views.js';
import { consentScreenUrl, loginScreenUrl, renderLoginPage } from './page.js';
import { passwordLogin } from './password-login.js';
import { prepareLogin, submitLogin } from './pipeline.js';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline.js', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline.js')>();
  return { ...actual, prepareLogin: vi.fn(actual.prepareLogin), submitLogin: vi.fn(actual.submitLogin) };
});

/** The provider app with alice and a transaction this browser is in. */
async function setUp(transaction: LoginTransaction = sampleTransaction(), options: Partial<OidcProviderOptions> = {}) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  await storeTransaction(db, transaction);
  return { db, app: await providerApp(db, options) };
}

function loginPost(password: string): Request {
  return formPost(
    '/login?transaction_id=txn-1',
    { transaction_id: 'txn-1', csrf_token: CSRF_TOKEN, username: 'alice', password },
    { Cookie: transactionCookie(), 'Sec-Fetch-Site': 'same-origin' },
  );
}

describe('renderLoginPage', () => {
  it('should render the default login view with the csrf_token', async () => {
    const response = await renderLoginPage(defaultViews, {
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      client: { clientId: 'client-1' },
    });

    expect(response.status).toBe(200);
    expect(response.body).toContain('<input type="hidden" name="csrf_token" value="csrf-1"/>');
  });

  it('should render the login view the app replaced', async () => {
    const views = createViews({ loginPage: (params: LoginPageParams) => <form>{params.csrfToken}</form> });

    const response = await renderLoginPage(views, {
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      client: { clientId: 'client-1' },
    });

    expect(response.body).toBe('<form>csrf-1</form>');
  });
});

describe('loginScreenUrl', () => {
  // RFC 9700 §2.1: the redirect origin never comes from the Host header of the request.
  it('should build the login URL on config.issuer', () => {
    const config = createProviderConfig({ issuer: 'https://op.example.com' });

    expect(loginScreenUrl(config, 'txn-1')).toBe('https://op.example.com/login?transaction_id=txn-1');
  });
});

describe('consentScreenUrl', () => {
  // RFC 9700 §2.1: the redirect origin never comes from the Host header of the request.
  it('should build the consent URL on config.issuer', () => {
    const config = createProviderConfig({ issuer: 'https://op.example.com' });

    expect(consentScreenUrl(config, 'txn-1')).toBe('https://op.example.com/consent?transaction_id=txn-1');
  });
});

describe('loginRoute', () => {
  describe('GET /login', () => {
    // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the username.
    it('should render the form for the transaction of the cookie', async () => {
      const { app } = await setUp(sampleTransaction({ loginHint: 'alice' }));

      const response = await app.request(requestTo('/login?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } }));
      const html = await response.text();

      expect(response.status).toBe(200);
      expect(html).toContain(`<input type="hidden" name="csrf_token" value="${CSRF_TOKEN}"/>`);
      expect(html).toContain('<input type="text" id="username" name="username" value="alice" required=""/>');
    });

    // /login is the same URL for every transaction: a stored copy would hand
    // the csrf_token (and login_hint) of one transaction to another.
    it('should forbid caches from storing the form', async () => {
      const { app } = await setUp();

      const response = await app.request(requestTo('/login?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } }));

      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('should answer the error page with 400 when the browser is in no transaction', async () => {
      const { app } = await setUp();

      const response = await app.request(requestTo('/login?transaction_id=txn-1'));

      expect(response.status).toBe(400);
      expect(await response.text()).toContain(
        '<p>No authorization request is in progress in this browser. Start again from the application.</p>',
      );
    });
  });

  describe('The forms of the login methods', () => {
    const loginPageRequest = () =>
      requestTo('/login?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } });

    it('should show the form of a method, with the values the login step checks, below the password form', async () => {
      const { app } = await setUp(sampleTransaction(), {
        loginMethods: [passwordLogin, passkeyLogin([])],
        loginMethodViews: [passkeyLoginView],
      });

      const html = await (await app.request(loginPageRequest())).text();

      expect(html).toContain('<input type="password" id="password" name="password" required=""/>');
      expect(html).toContain(
        '<hr/><form method="post" action="/login?transaction_id=txn-1">' +
          '<input type="hidden" name="transaction_id" value="txn-1"/>' +
          `<input type="hidden" name="csrf_token" value="${CSRF_TOKEN}"/>` +
          '<input type="hidden" name="login_method" value="passkey"/>',
      );
    });

    it('should tell the login view whether the password is offered', async () => {
      const loginPage = vi.fn((params: LoginPageParams) => <p>{String(params.offersPassword)}</p>);
      const { app } = await setUp(sampleTransaction(), {
        loginMethods: [passkeyLogin([])],
        loginMethodViews: [passkeyLoginView],
        views: { loginPage },
      });

      expect(await (await app.request(loginPageRequest())).text()).toBe('<p>false</p>');
      expect(loginPage.mock.calls[0]?.[0].loginMethods).toHaveLength(1);
    });

    it('should answer 500 for a method without a view, not a page without its form', async () => {
      const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { app } = await setUp(sampleTransaction(), { loginMethods: [passwordLogin, passkeyLogin([])] });

      const response = await app.request(loginPageRequest());

      expect(response.status).toBe(500);
      expect(String(report.mock.calls[0]?.[0])).toContain('The login method "passkey" has no view.');
      report.mockRestore();
    });
  });

  it('should send the response of a function in place of the form, and of the answer to it', async () => {
    const { app } = await setUp();
    const answer = { kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } } as const;
    vi.mocked(prepareLogin).mockResolvedValueOnce(answer);
    vi.mocked(submitLogin).mockResolvedValueOnce(answer);

    for (const request of [requestTo('/login?transaction_id=txn-1'), loginPost('correct-password')]) {
      const response = await app.request(request);

      expect([response.status, response.headers.get('X-Policy'), await response.json()]).toEqual([403, 'closed', { closed: true }]);
    }
  });

  describe('POST /login', () => {
    // OIDC Core 1.0 §3.1.2.3: the signed-in End-User continues to consent with the session cookie.
    it('should redirect to the consent screen with the session cookie', async () => {
      const { app, db } = await setUp();

      const response = await app.request(loginPost('correct-password'));
      const [sessionId] = [...db.browserSessions.keys()];

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://op.example.com/consent?transaction_id=txn-1');
      expect(response.headers.getSetCookie()).toEqual([
        `session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`,
      ]);
    });

    // Post/Redirect/Get: a reload of the page of the next method does not send the first one again.
    it('should redirect to the login page, without a session cookie, while the login needs another method', async () => {
      const { app, db } = await setUp(sampleTransaction(), {
        loginMethods: [passwordLogin, totpLogin({ alice: 'secret-of-alice' })],
        loginPolicy: () => ({ next: ['totp'] }),
      });

      const response = await app.request(loginPost('correct-password'));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://op.example.com/login?transaction_id=txn-1');
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(db.browserSessions.size).toBe(0);
    });

    it('should redirect to the screen of the OP that asked for the login, with the session cookie', async () => {
      const { app, db } = await setUp({ ...sampleTransaction(), returnTo: '/ciba' });

      const response = await app.request(loginPost('correct-password'));
      const [sessionId] = [...db.browserSessions.keys()];

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://op.example.com/ciba');
      expect(response.headers.getSetCookie()).toContain(`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`);
    });

    it('should show the form again with the failure and the attempts left', async () => {
      const { app } = await setUp();

      const response = await app.request(loginPost('wrong-password'));

      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<p style="color: red;">Invalid credentials. Attempts remaining: 4</p>');
    });

    it('should answer 429 once the attempts are used up', async () => {
      const { app } = await setUp(sampleTransaction({ failedAttempts: 4 }));

      const response = await app.request(loginPost('wrong-password'));

      expect(response.status).toBe(429);
      expect(await response.text()).toContain('<p>Too many login attempts</p>');
    });

    it('should answer 403 for a form posted from another site', async () => {
      const { app } = await setUp();

      const response = await app.request(
        formPost(
          '/login?transaction_id=txn-1',
          { transaction_id: 'txn-1', csrf_token: CSRF_TOKEN, username: 'alice', password: 'correct-password' },
          { Cookie: transactionCookie(), 'Sec-Fetch-Site': 'cross-site' },
        ),
      );

      expect(response.status).toBe(403);
      expect(await response.text()).toContain(
        '<p>This form can only be submitted from the authorization server itself.</p>',
      );
    });
  });
});
