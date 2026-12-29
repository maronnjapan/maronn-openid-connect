/** @jsxImportSource hono/jsx */
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies, withCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import { scriptRedirectTargetOf } from '../../redirect-script.js';
import { endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf } from '../../request.js';
import {
  logoutViews,
  type LogoutCompletedPageParams,
  type LogoutConfirmationPageParams,
  type LogoutNotificationPageParams,
} from '../../views.js';
import type { LogoutOutcome } from './outcome.js';
import { approveLogout } from './steps/approve-logout.js';
import { processEndSessionRequest } from './steps/process-end-session-request.js';

export const logoutRoute = { path: '/logout', handlers: { GET: endSessionByQuery, POST: endSessionByForm } } satisfies ScreenRoute;
export const logoutApproveRoute = { path: '/logout/approve', handlers: { POST: approve } } satisfies ScreenRoute;

export function renderLogoutConfirmationPage(
  views: Views,
  params: LogoutConfirmationPageParams,
): Promise<ProviderResponse> {
  const screens = logoutViews(views);
  return renderView(<screens.logoutConfirmationPage {...params} />);
}

export function renderLogoutCompletedPage(views: Views, params: LogoutCompletedPageParams): Promise<ProviderResponse> {
  const screens = logoutViews(views);
  return renderView(<screens.logoutCompletedPage {...params} />);
}

export function renderLogoutNotificationPage(views: Views, params: LogoutNotificationPageParams): Promise<ProviderResponse> {
  const screens = logoutViews(views);
  return renderView(<screens.logoutNotificationPage {...params} />, {
    headers: { 'Referrer-Policy': 'no-referrer' },
  });
}

async function respond(views: Views, outcome: LogoutOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'invalid_confirmation') {
    // [^rp-initiated-logout.logout.page.1]
    return renderErrorPage(views, { error: 'Invalid logout confirmation', statusCode: 400 });
  }
  if (outcome.kind === 'confirmation') {
    return withCookies(
      await renderLogoutConfirmationPage(views, {
        csrfToken: outcome.csrfToken,
        ...(outcome.error === undefined ? {} : { error: outcome.error }),
      }),
      outcome.cookies,
    );
  }
  if (outcome.kind === 'redirect') {
    if (outcome.frontchannelLogoutUris.length > 0) {
      // [^rp-initiated-logout.logout.page.2]
      return withCookies(
        await renderLogoutNotificationPage(views, {
          frontchannelLogoutUris: outcome.frontchannelLogoutUris,
          redirectTo: scriptRedirectTargetOf(outcome.location),
        }),
        outcome.cookies,
      );
    }
    // [^rp-initiated-logout.logout.page.3]
    return redirectWithCookies(outcome.location, outcome.cookies);
  }
  if (outcome.frontchannelLogoutUris.length > 0) {
    return withCookies(
      await renderLogoutNotificationPage(views, { frontchannelLogoutUris: outcome.frontchannelLogoutUris }),
      outcome.cookies,
    );
  }
  return withCookies(await renderLogoutCompletedPage(views, {}), outcome.cookies);
}

async function endSessionByQuery({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, endSessionQueryRequestOf(request));

  return respond(views, outcome);
}

async function endSessionByForm({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, await endSessionFormRequestOf(request));

  return respond(views, outcome);
}

async function approve({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [approve-logout] 確認済み: セッションを終える — RP-Initiated Logout 1.0 §2
  const outcome = await approveLogout(deps, await logoutApprovalOf(request));

  return respond(views, outcome);
}
