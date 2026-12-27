/** @jsxImportSource hono/jsx */
import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { ProviderConfig } from '../../../../config.js';
import type { ProviderResponse } from '../../../../http.js';
import { loginScreenUrl } from '../../../../endpoints/login/page.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies, withCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import {
  deviceApprovalRequestOf,
  deviceDecisionSubmissionOf,
  deviceUserCodeQueryOf,
  deviceUserCodeSubmissionOf,
} from '../../request.js';
import {
  deviceViews,
  type DeviceApprovalPageParams,
  type DeviceCompletedPageParams,
  type DeviceVerificationPageParams,
} from '../../views.js';
import { deviceApprovalPathOf, type DeviceOutcome } from './outcome.js';
import { prepareDeviceApproval } from './steps/prepare-approval.js';
import { prepareDeviceUserCodeForm } from './steps/prepare-user-code-form.js';
import { submitDeviceDecision } from './steps/submit-decision.js';
import { submitDeviceUserCode } from './steps/submit-user-code.js';

export const deviceRoute = { path: '/device', handlers: { GET: showDeviceVerification, POST: submitUserCode } } satisfies ScreenRoute;
export const deviceApproveRoute = { path: '/device/approve', handlers: { GET: showDeviceApproval, POST: decideDevice } } satisfies ScreenRoute;

export function renderDeviceVerificationPage(
  views: Views,
  params: DeviceVerificationPageParams,
): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceVerificationPage {...params} />);
}

export function renderInvalidUserCode(views: Views, userCode: string): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(
    <screens.deviceVerificationPage userCode={userCode} error={INVALID_USER_CODE_MESSAGE} />,
    { status: 400 },
  );
}

export function renderDeviceApprovalPage(views: Views, params: DeviceApprovalPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceApprovalPage {...params} />);
}

export function renderDeviceCompletedPage(views: Views, params: DeviceCompletedPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceCompletedPage {...params} />);
}

async function respond(config: ProviderConfig, views: Views, outcome: DeviceOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'code_entry') return renderDeviceVerificationPage(views, { userCode: outcome.userCode });
  if (outcome.kind === 'invalid_user_code') return renderInvalidUserCode(views, outcome.userCode);
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'code_accepted') {
    const approvalUrl = new URL(deviceApprovalPathOf(outcome.userCode), config.issuer).toString();
    return redirectWithCookies(approvalUrl, outcome.cookies);
  }
  if (outcome.kind === 'login') {
    return redirectWithCookies(loginScreenUrl(config, outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'approval') {
    return renderDeviceApprovalPage(views, {
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
      clientId: outcome.clientId,
      scopes: outcome.scopes,
    });
  }
  return withCookies(await renderDeviceCompletedPage(views, {
    approved: outcome.approved,
    clientId: outcome.clientId,
  }), outcome.cookies);
}

async function showDeviceVerification({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(deps.config, views, outcome);
}

async function submitUserCode({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request));

  return respond(deps.config, views, outcome);
}

async function showDeviceApproval({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-approval] ログインを求め、承認画面を用意する — RFC 8628 §3.3
  const outcome = await prepareDeviceApproval(deps, deviceApprovalRequestOf(request, edge));

  return respond(deps.config, views, outcome);
}

async function decideDevice({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request, edge));

  return respond(deps.config, views, outcome);
}
