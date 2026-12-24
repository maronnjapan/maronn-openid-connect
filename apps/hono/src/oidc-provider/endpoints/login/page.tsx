/** @jsxImportSource hono/jsx */
import type { ProviderConfig } from '../../config.js';
import { buildTransactionPath } from '../../core/index.js';
import { features } from '../../features/enabled.js';
import { loginMethodViewsOf } from '../../features/feature.js';
import type { ProviderResponse } from '../../http.js';
import { renderErrorPage } from '../../pages/errors.js';
import { redirectWithCookies } from '../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../pages/screen.js';
import { renderView, type LoginPageParams, type ViewResult, type Views } from '../../views.js';
import { toResponse } from '../handler.js';
import type { LoginMethodDisplay } from './login-method.js';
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

function loginPageParams(views: Views, screen: LoginScreen): LoginPageParams {
  return {
    transactionId: screen.transactionId,
    csrfToken: screen.csrfToken,
    loginHint: screen.loginHint,
    client: screen.client,
    loginMethods: renderLoginMethods(views, screen.loginMethods),
  };
}

function renderLoginMethods(views: Views, loginMethods: LoginMethodDisplay[]): ViewResult[] {
  const methodViews = loginMethodViewsOf(features);
  return loginMethods.flatMap(({ id, display }) =>
    methodViews.filter((view) => view.id === id).map((view) => view.render(views, display)),
  );
}

export function consentScreenUrl(config: ProviderConfig, transactionId: string): string {
  return new URL(buildTransactionPath('/consent', transactionId), config.issuer).toString();
}

async function showLogin({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
  if (screen.kind === 'error') return renderErrorPage(views, screen);
  if (screen.kind === 'response') return toResponse(screen.response);
  return renderLoginPage(views, loginPageParams(views, screen));
}

async function signIn({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  const outcome = await submitLogin(deps, await loginSubmissionOf(request));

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
      ...loginPageParams(views, outcome.screen),
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  // [^login.page.2]
  return redirectWithCookies(consentScreenUrl(deps.config, outcome.transactionId), outcome.cookies);
}
