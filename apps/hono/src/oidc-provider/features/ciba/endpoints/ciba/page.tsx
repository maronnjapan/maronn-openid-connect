/** @jsxImportSource hono/jsx */
import type { ProviderConfig } from '../../../../config.js';
import type { ProviderResponse } from '../../../../http.js';
import { loginScreenUrl } from '../../../../endpoints/login/page.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import { cibaViews, type CibaCompletedPageParams, type CibaPendingRequestsPageParams } from '../../views.js';
import { cibaDecisionSubmissionOf, cibaDeviceRequestOf } from '../../request.js';
import type { CibaOutcome } from './outcome.js';
import { prepareCibaDevice } from './steps/prepare-device.js';
import { submitCibaDecision } from './steps/submit-decision.js';

export const cibaRoute = { path: '/ciba', handlers: { GET: showCibaDevice } } satisfies ScreenRoute;
export const cibaApproveRoute = { path: '/ciba/approve', handlers: { POST: decideCiba } } satisfies ScreenRoute;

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

async function respond(config: ProviderConfig, views: Views, outcome: CibaOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'invalid_decision') {
    return renderErrorPage(views, {
      error: 'invalid_request',
      errorDescription: 'decision must be approve or deny',
      statusCode: 400,
    });
  }
  if (outcome.kind === 'login') {
    return redirectWithCookies(loginScreenUrl(config, outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'pending_requests') {
    return renderCibaPendingRequestsPage(views, { requests: outcome.requests });
  }
  return renderCibaCompletedPage(views, {
    approved: outcome.approved,
    clientId: outcome.clientId,
  });
}

async function showCibaDevice({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-device] ログインを求め、保留中のリクエストを並べる
  const outcome = await prepareCibaDevice(deps, cibaDeviceRequestOf(request, edge));

  return respond(deps.config, views, outcome);
}

async function decideCiba({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] 保留中のリクエストを承認または拒否する — CIBA Core 1.0 §7.1 (authentication device)
  const outcome = await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request, edge));

  return respond(deps.config, views, outcome);
}
