/** @jsxImportSource hono/jsx */
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { withCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import {
  cibaViews,
  type CibaCompletedPageParams,
  type CibaLoginPageParams,
  type CibaPendingRequestsPageParams,
} from '../../views.js';
import { cibaDecisionSubmissionOf, cibaDeviceRequestOf, cibaLoginSubmissionOf } from '../../request.js';
import type { CibaOutcome } from './outcome.js';
import { prepareCibaDevice } from './steps/prepare-device.js';
import { submitCibaDecision } from './steps/submit-decision.js';
import { submitCibaLogin } from './steps/submit-login.js';

export const cibaRoute = { path: '/ciba', handlers: { GET: showCibaDevice } } satisfies ScreenRoute;
export const cibaLoginRoute = { path: '/ciba/login', handlers: { POST: signInCiba } } satisfies ScreenRoute;
export const cibaApproveRoute = { path: '/ciba/approve', handlers: { POST: decideCiba } } satisfies ScreenRoute;

export function renderCibaLoginPage(views: Views, params: CibaLoginPageParams): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaLoginPage {...params} />);
}

export function renderCibaPendingRequestsPage(
  views: Views,
  params: CibaPendingRequestsPageParams,
): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaPendingRequestsPage {...params} />);
}

export function renderCibaCompletedPage(views: Views, params: CibaCompletedPageParams): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaCompletedPage {...params} />);
}

async function respond(views: Views, outcome: CibaOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'session_required') {
    return renderErrorPage(views, {
      error: 'Sign in again to review this request',
      statusCode: 401,
    });
  }
  if (outcome.kind === 'invalid_decision') {
    return renderErrorPage(views, {
      error: 'invalid_request',
      errorDescription: 'decision must be approve or deny',
      statusCode: 400,
    });
  }
  if (outcome.kind === 'locked_out') {
    // [^ciba.ciba.page.1]
    return renderErrorPage(views, {
      error: 'Too many login attempts',
      statusCode: 429,
    });
  }
  if (outcome.kind === 'login') {
    return withCookies(await renderCibaLoginPage(views, {
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
    }), outcome.cookies);
  }
  if (outcome.kind === 'invalid_credentials') {
    return renderCibaLoginPage(views, {
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'pending_requests') {
    return withCookies(
      await renderCibaPendingRequestsPage(views, { requests: outcome.requests }),
      outcome.cookies,
    );
  }
  return renderCibaCompletedPage(views, {
    approved: outcome.approved,
    clientId: outcome.clientId,
  });
}

async function showCibaDevice({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-device] 保留中のリクエストを並べるか、ログインを始める
  const outcome = await prepareCibaDevice(deps, cibaDeviceRequestOf(request, edge));

  return respond(views, outcome);
}

async function signInCiba({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる
  const outcome = await submitCibaLogin(deps, await cibaLoginSubmissionOf(request, edge));

  return respond(views, outcome);
}

async function decideCiba({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] 保留中のリクエストを承認または拒否する — CIBA Core 1.0 §7.1 (authentication device)
  const outcome = await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request, edge));

  return respond(views, outcome);
}
