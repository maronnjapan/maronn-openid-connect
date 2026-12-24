import type { ReactNode } from 'react';
import { ClientSummary, clientDisplayName } from '../../client-summary';
import { AuthTransactionErrorCode, buildTransactionPath } from '../../core';
import { features } from '../../features/enabled';
import { loginMethodViewsOf } from '../../features/feature';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { pageUrl, redirectFromPage, type PageInput, type PageRedirect, type ProviderPage } from '../../pages/react-page';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import type { LoginMethodDisplay } from './login-method';
import { prepareLogin, submitLogin } from './pipeline';
import { loginRequestOf, loginSubmissionOf } from './request';

export const loginPage = { path: '/login', render: renderLoginPage } satisfies ProviderPage;
export const loginAnswerRoute = { path: '/login/answer', handlers: { GET: answerLoginPage } } satisfies ProviderRoute;
export const loginSubmitRoute = { path: '/login/submit', handlers: { POST: submitLoginForm } } satisfies ProviderRoute;

async function renderLoginPage({ request, deps, Script }: PageInput): Promise<ReactNode | PageRedirect | undefined> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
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
      <form method="post" action={buildTransactionPath('/login/submit', screen.transactionId)}>
        <input type="hidden" name="transaction_id" value={screen.transactionId} />
        <input type="hidden" name="csrf_token" value={screen.csrfToken} />
        <div>
          <label htmlFor="username">Username:</label>
          <input
            type="text"
            id="username"
            name="username"
            defaultValue={screen.loginHint}
            required
          />
        </div>
        <div>
          <label htmlFor="password">Password:</label>
          <input type="password" id="password" name="password" required />
        </div>
        <button type="submit">Login</button>
      </form>
      <LoginMethods loginMethods={screen.loginMethods} Script={Script} />
    </main>
  );
}

async function answerLoginPage({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/login', request), [], 303);
}

async function submitLoginForm({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const outcome = await submitLogin(deps, await loginSubmissionOf(request));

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
  // [^nextjs.login.pages.2]
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
    303,
  );
}

function LoginMethods({ loginMethods, Script }: { loginMethods: LoginMethodDisplay[]; Script: PageInput['Script'] }) {
  const views = loginMethodViewsOf(features);
  return loginMethods.flatMap(({ id, display }) =>
    views
      .filter((view) => view.id === id)
      .map((view) => <div key={id}>{view.render(display, { Script })}</div>),
  );
}
