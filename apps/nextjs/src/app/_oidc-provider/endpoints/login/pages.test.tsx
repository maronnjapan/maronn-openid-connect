import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerRequestOf, providerRequestTo, formPost } from '../../../../test-support/context';
import { storeTransaction } from '../../../../test-support/fixtures';
import { codeLogin, codeLoginView } from '../../../../test-support/login-methods';
import { loginMethodViewsFor, type OidcProviderOptions } from '../../app';
import { registerUser } from '../../db/memory/users';
import type { LoginTransaction } from '../../login-progress';
import type { PageInput, PageRedirect } from '../../pages/react-page';
import { edge } from '../../provider';
import type { ProviderResponse } from '../handler';
import { loginAnswerRoute, loginPage, loginSubmitRoute } from './pages';
import { passwordLogin } from './password-login';
import { prepareLogin } from './pipeline';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline')>();
  return { ...actual, prepareLogin: vi.fn(actual.prepareLogin) };
});

/** The page of a transaction this browser is in, for a query. */
async function rendered(
  query: string,
  input: {
    transaction?: Partial<LoginTransaction>;
    options?: Partial<OidcProviderOptions>;
    loginMethodViews?: PageInput['loginMethodViews'];
  } = {},
): Promise<ReactNode | PageRedirect | undefined> {
  const { deps, stores } = await providerDependencies({ options: input.options });
  await storeTransaction(stores, 'txn-1', input.transaction);
  const request = providerRequestTo('/login' + query, { headers: { Cookie: '__Host-oidc_txn=txn-1' } });
  const Script: PageInput['Script'] = ({ src }) => <script src={src} data-after-react="" />;
  return loginPage.render({ request, deps, edge, loginMethodViews: input.loginMethodViews ?? loginMethodViewsFor({}), Script });
}

/** The HTML of the screen a page shows. */
function htmlOf(page: ReactNode | PageRedirect): string {
  if (typeof page === 'object' && page !== null && 'redirectTo' in page) throw new Error(`The page sends the browser to ${page.redirectTo}`);
  return renderToStaticMarkup(page);
}

describe('loginPage', () => {
  // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the username.
  it('should render the form that posts the transaction and its csrf_token to /login/submit', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1', { transaction: { loginHint: 'alice@example.com' } }));

    expect(html).toContain('<form action="/login/submit?transaction_id=txn-1" method="post">');
    expect(html).toContain('<input type="hidden" name="transaction_id" value="txn-1"/>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-txn-1"/>');
    expect(html).toContain('<input type="hidden" name="login_method" value="password"/>');
    expect(html).toContain('value="alice@example.com"');
    expect(html).not.toContain('role="alert"');
  });

  it('should show the failure and the attempts left after wrong credentials', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1&error=invalid_credentials&remaining=4'));

    expect(html).toContain('Invalid credentials. Attempts remaining: 4');
  });

  it('should render nothing when the URL names another transaction than the cookie', async () => {
    expect(await rendered('?transaction_id=txn-2')).toBeUndefined();
  });

  it('should load the script of the Google button with the Script of the framework', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1', { options: { config: { issuer: 'https://op.example.com', googleLogin: { clientId: 'google-client' } } } }));

    expect(html).toContain('<script src="https://accounts.google.com/gsi/client" data-after-react="">');
    expect(html).toContain('data-login_uri="https://op.example.com/login/google"');
  });

  describe('The forms of the login methods', () => {
    it('should show the form of a method, with the values the login step checks, below the password form', async () => {
      const html = htmlOf(
        await rendered('?transaction_id=txn-1', {
          options: { loginMethods: [passwordLogin, codeLogin] },
          loginMethodViews: [codeLoginView],
        }),
      );

      expect(html.indexOf('name="password"')).toBeLessThan(html.indexOf('value="code"'));
      expect(html).toContain(
        '<div><form action="/login/submit?transaction_id=txn-1" method="post">' +
          '<input type="hidden" name="transaction_id" value="txn-1"/>' +
          '<input type="hidden" name="csrf_token" value="csrf-txn-1"/>' +
          '<input type="hidden" name="login_method" value="code"/>' +
          '<script src="/code.js" data-after-react=""></script>' +
          '<input maxLength="6" name="code"/></form></div>',
      );
    });

    it('should leave out the password form when the password is not offered', async () => {
      const html = htmlOf(
        await rendered('?transaction_id=txn-1', {
          options: { loginMethods: [codeLogin] },
          loginMethodViews: [codeLoginView],
        }),
      );

      expect(html).toContain('name="code"');
      expect(html).not.toContain('name="password"');
      expect(html).not.toContain('No login method is available.');
    });

    it('should say so when no login method is available', async () => {
      const html = htmlOf(await rendered('?transaction_id=txn-1', { options: { loginMethods: [] } }));

      expect(html).toContain('<p>No login method is available. Start again from the application.</p>');
      expect(html).not.toContain('<form');
    });

    it('should fail for a method without a view, not show a page without its form', async () => {
      const page = await rendered('?transaction_id=txn-1', {
        options: { loginMethods: [passwordLogin, codeLogin] },
        loginMethodViews: [],
      });

      expect(() => htmlOf(page)).toThrow('The login method "code" has no view.');
    });
  });

  // A page of Next.js decides neither the status, the headers nor the body, so a route sends the response.
  it('should send the browser to /login/answer when a function answers in place of the screen', async () => {
    vi.mocked(prepareLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403 } });

    expect(await rendered('?transaction_id=txn-1')).toEqual({ redirectTo: 'https://op.example.com/login/answer?transaction_id=txn-1' });
  });
});

describe('loginAnswerRoute', () => {
  async function answered(): Promise<ProviderResponse> {
    const { deps } = await providerDependencies();
    return loginAnswerRoute.handlers.GET({ request: providerRequestTo('/login/answer?transaction_id=txn-1'), deps, edge });
  }

  it('should send the response of the function as it is', async () => {
    vi.mocked(prepareLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });

    expect(await answered()).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });

  it('should go back to the screen when no function answers', async () => {
    expect(await answered()).toMatchObject({ status: 303, headers: { Location: 'https://op.example.com/login?transaction_id=txn-1' } });
  });
});

describe('loginSubmitRoute', () => {
  /** The provider with alice, a code as the second method for everyone, and a transaction this browser is in. */
  async function setUp(transaction: Partial<LoginTransaction> = {}) {
    const { deps, db, stores } = await providerDependencies({
      options: {
        loginMethods: [passwordLogin, codeLogin],
        loginPolicy: ({ completed }) =>
          completed.some(({ method }) => method === 'code') ? { complete: true } : { next: ['code'] },
      },
    });
    await registerUser(db, { sub: 'alice', password: 'correct-password' });
    await storeTransaction(stores, 'txn-1', transaction);
    /** The csrf_token of the form this browser is shown now, and the answer to sending it. */
    const submit = (fields: Record<string, string>): Promise<ProviderResponse> => {
      const request = formPost(
        '/login/submit?transaction_id=txn-1',
        { transaction_id: 'txn-1', csrf_token: 'csrf-txn-1', ...fields },
        { Cookie: '__Host-oidc_txn=txn-1', 'Sec-Fetch-Site': 'same-origin' },
      );
      return loginSubmitRoute.handlers.POST({ request: providerRequestOf(request), deps, edge });
    };
    return { db, submit };
  }

  // Post/Redirect/Get: a reload of the page of the next method does not send the first one again.
  it('should go back to the login page, without a session cookie, while the login needs another method', async () => {
    const { db, submit } = await setUp();

    const answer = await submit({ login_method: 'password', username: 'alice', password: 'correct-password' });

    expect(answer).toEqual({
      status: 303,
      headers: { Location: 'https://op.example.com/login?transaction_id=txn-1' },
      cookies: [],
      body: null,
    });
    expect(db.browserSessions.size).toBe(0);
  });

  // OIDC Core 1.0 §3.1.2.3: the End-User is signed in once every method the loginPolicy asks for is done.
  it('should go on to the consent screen with the session cookie after the last method', async () => {
    const { db, submit } = await setUp();
    await submit({ login_method: 'password', username: 'alice', password: 'correct-password' });

    const answer = await submit({ login_method: 'code', code: '123456' });

    const [sessionId] = [...db.browserSessions.keys()];
    expect(answer).toEqual({
      status: 303,
      headers: { Location: 'https://op.example.com/consent?transaction_id=txn-1' },
      cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
      body: null,
    });
  });

  // /device and /ciba ask for the login of this page, so the browser goes back there and not to /consent.
  it('should go back to the screen of the provider that asked for the login after the last method', async () => {
    const { db, submit } = await setUp({ returnTo: '/ciba' });
    await submit({ login_method: 'password', username: 'alice', password: 'correct-password' });

    const answer = await submit({ login_method: 'code', code: '123456' });

    const [sessionId] = [...db.browserSessions.keys()];
    expect(answer).toEqual({
      status: 303,
      headers: { Location: 'https://op.example.com/ciba' },
      cookies: [
        `session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`,
        '__Host-oidc_txn=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
      ],
      body: null,
    });
  });
});
