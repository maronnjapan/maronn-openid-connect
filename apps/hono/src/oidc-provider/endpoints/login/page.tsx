/** @jsxImportSource hono/jsx */
import type { ProviderConfig } from '../../config.js';
import { buildTransactionPath } from '../../core/index.js';
import type { ProviderResponse } from '../../http.js';
import { renderErrorPage } from '../../pages/errors.js';
import { redirectWithCookies } from '../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../pages/screen.js';
import { renderView, type LoginPageParams, type Views } from '../../views.js';
import { toResponse } from '../handler.js';
import { loginMethodViewOf } from './login-method-view.js';
import { PASSWORD_LOGIN_ID } from './password-login.js';
import { prepareLogin, submitLogin } from './pipeline.js';
import { loginRequestOf, loginSubmissionOf } from './request.js';
import type { LoginScreen } from './screen.js';

export const loginRoute = {
  path: '/login',
  handlers: { GET: showLogin, POST: signIn },
} satisfies ScreenRoute;

export function renderLoginPage(views: Views, params: LoginPageParams): Promise<ProviderResponse> {
  return renderView(<views.loginPage {...params} />);
}

function loginPageParams(
  { views, loginMethodViews }: Pick<ScreenInput, 'views' | 'loginMethodViews'>,
  screen: LoginScreen,
): LoginPageParams {
  const { transactionId, csrfToken, loginHint, client } = screen;
  // [^login.page.3]
  const others = screen.loginMethods.filter(({ id }) => id !== PASSWORD_LOGIN_ID);
  return {
    transactionId,
    csrfToken,
    loginHint,
    client,
    offersPassword: screen.loginMethods.some(({ id }) => id === PASSWORD_LOGIN_ID),
    loginMethods: others.map(({ id, display }) =>
      loginMethodViewOf(loginMethodViews, id).render(views, display, { loginMethod: id, transactionId, csrfToken }),
    ),
  };
}

export function loginScreenUrl(config: ProviderConfig, transactionId: string): string {
  return new URL(buildTransactionPath('/login', transactionId), config.issuer).toString();
}

export function consentScreenUrl(config: ProviderConfig, transactionId: string): string {
  return new URL(buildTransactionPath('/consent', transactionId), config.issuer).toString();
}

async function showLogin(input: ScreenInput): Promise<ProviderResponse> {
  const { request, deps, edge, views } = input;
  const screen = await prepareLogin(deps, loginRequestOf(request, edge));
  if (screen.kind === 'error') return renderErrorPage(views, screen);
  if (screen.kind === 'response') return toResponse(screen.response);
  return renderLoginPage(views, loginPageParams(input, screen));
}

async function signIn(input: ScreenInput): Promise<ProviderResponse> {
  const { request, deps, edge, views } = input;
  const outcome = await submitLogin(deps, await loginSubmissionOf(request, edge));

  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'locked_out') {
    return renderErrorPage(views, {
      error: 'Too many login attempts',
      statusCode: 429,
    });
  }
  if (outcome.kind === 'invalid_credentials') {
    // [^login.page.1]
    return renderLoginPage(views, {
      ...loginPageParams(input, outcome.screen),
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  // [^login.page.4]
  if (outcome.kind === 'continue') return redirectWithCookies(loginScreenUrl(deps.config, outcome.transactionId));
  if (outcome.kind === 'returned') return redirectWithCookies(outcome.location, outcome.cookies);
  // [^login.page.2]
  return redirectWithCookies(consentScreenUrl(deps.config, outcome.transactionId), outcome.cookies);
}
