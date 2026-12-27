import type { ReactNode } from 'react';
import { ClientSummary, clientDisplayName } from '../../client-summary';
import { AuthTransactionErrorCode, buildTransactionPath } from '../../core';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { pageUrl, redirectFromPage, type PageInput, type PageRedirect, type ProviderPage } from '../../pages/react-page';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import { LoginMethodForm } from './login-method-form';
import { loginMethodViewOf } from './login-method-view';
import { PASSWORD_LOGIN_ID } from './password-login';
import { prepareLogin, submitLogin } from './pipeline';
import { loginRequestOf, loginSubmissionOf } from './request';
import type { LoginScreen } from './screen';

export const loginPage = { path: '/login', render: renderLoginPage } satisfies ProviderPage;
export const loginAnswerRoute = { path: '/login/answer', handlers: { GET: answerLoginPage } } satisfies ProviderRoute;
export const loginSubmitRoute = { path: '/login/submit', handlers: { POST: submitLoginForm } } satisfies ProviderRoute;

async function renderLoginPage(input: PageInput): Promise<ReactNode | PageRedirect | undefined> {
  const { request, deps, edge } = input;
  const screen = await prepareLogin(deps, loginRequestOf(request, edge));
  if (screen.kind === 'error') return undefined;
  if (screen.kind === 'response') return redirectFromPage(deps.config.issuer, '/login/answer', request);

  const query = new URLSearchParams(request.query);
  const errorMessage =
    query.get('error') === 'invalid_credentials'
      ? `Invalid credentials${query.get('remaining') ? `. Attempts remaining: ${query.get('remaining')}` : ''}`
      : null;

  return (
    <main>
      <h1>Login</h1>
      <ClientSummary client={screen.client}>
        Sign in to continue to <strong>{clientDisplayName(screen.client)}</strong>.
      </ClientSummary>
      {errorMessage ? (
        <p role="alert" style={{ color: 'red' }}>
          {errorMessage}
        </p>
      ) : null}
      <LoginMethods screen={screen} page={input} />
    </main>
  );
}

async function answerLoginPage({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareLogin(deps, loginRequestOf(request, edge));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/login', request), [], 303);
}

async function submitLoginForm({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const outcome = await submitLogin(deps, await loginSubmissionOf(request, edge));

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'locked_out') {
    return redirectToErrorPage(
      issuer,
      AuthTransactionErrorCode.MaxAttemptsExceeded,
      'Too many login attempts. Start again from the application.',
    );
  }
  if (outcome.kind === 'invalid_credentials') {
    // [^nextjs.login.pages.1]
    const retry = new URL(buildTransactionPath('/login', outcome.screen.transactionId), issuer);
    retry.searchParams.set('error', 'invalid_credentials');
    retry.searchParams.set('remaining', String(outcome.remainingAttempts));
    return redirectWithCookies(retry.toString(), [], 303);
  }
  if (outcome.kind === 'continue') {
    // [^login.page.4]
    return redirectWithCookies(new URL(buildTransactionPath('/login', outcome.transactionId), issuer).toString(), [], 303);
  }
  if (outcome.kind === 'returned') return redirectWithCookies(outcome.location, outcome.cookies, 303);
  // [^nextjs.login.pages.2]
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
    303,
  );
}

function LoginMethods({
  screen: { loginMethods, transactionId, csrfToken, loginHint },
  page: { loginMethodViews, Script },
}: {
  screen: LoginScreen;
  page: Pick<PageInput, 'loginMethodViews' | 'Script'>;
}) {
  const offersPassword = loginMethods.some(({ id }) => id === PASSWORD_LOGIN_ID);
  // [^login.page.3]
  const others = loginMethods.filter(({ id }) => id !== PASSWORD_LOGIN_ID);
  return (
    <>
      {offersPassword ? (
        <LoginMethodForm loginMethod={PASSWORD_LOGIN_ID} transactionId={transactionId} csrfToken={csrfToken}>
          <div>
            <label htmlFor="username">Username:</label>
            <input type="text" id="username" name="username" defaultValue={loginHint} required />
          </div>
          <div>
            <label htmlFor="password">Password:</label>
            <input type="password" id="password" name="password" required />
          </div>
          <button type="submit">Login</button>
        </LoginMethodForm>
      ) : null}
      {others.map(({ id, display }) => (
        <div key={id}>
          {loginMethodViewOf(loginMethodViews, id).render(display, { loginMethod: id, transactionId, csrfToken, Script })}
        </div>
      ))}
      {loginMethods.length === 0 ? <p>No login method is available. Start again from the application.</p> : null}
    </>
  );
}
