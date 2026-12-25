/** @jsxImportSource hono/jsx */
import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { withCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import {
  deviceDecisionSubmissionOf,
  deviceLoginSubmissionOf,
  deviceUserCodeQueryOf,
  deviceUserCodeSubmissionOf,
} from '../../request.js';
import {
  deviceViews,
  type DeviceApprovalPageParams,
  type DeviceCompletedPageParams,
  type DeviceLoginPageParams,
  type DeviceVerificationPageParams,
} from '../../views.js';
import type { DeviceOutcome } from './outcome.js';
import { prepareDeviceUserCodeForm } from './steps/prepare-user-code-form.js';
import { submitDeviceDecision } from './steps/submit-decision.js';
import { submitDeviceLogin } from './steps/submit-login.js';
import { submitDeviceUserCode } from './steps/submit-user-code.js';

export const deviceRoute = { path: '/device', handlers: { GET: showDeviceVerification, POST: submitUserCode } } satisfies ScreenRoute;
export const deviceLoginRoute = { path: '/device/login', handlers: { POST: signInDevice } } satisfies ScreenRoute;
export const deviceApproveRoute = { path: '/device/approve', handlers: { POST: decideDevice } } satisfies ScreenRoute;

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

export function renderDeviceLoginPage(views: Views, params: DeviceLoginPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceLoginPage {...params} />);
}

export function renderDeviceApprovalPage(views: Views, params: DeviceApprovalPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceApprovalPage {...params} />);
}

export function renderDeviceCompletedPage(views: Views, params: DeviceCompletedPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceCompletedPage {...params} />);
}

async function respond(views: Views, outcome: DeviceOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'code_entry') return renderDeviceVerificationPage(views, { userCode: outcome.userCode });
  if (outcome.kind === 'invalid_user_code') return renderInvalidUserCode(views, outcome.userCode);
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'session_required') {
    return renderErrorPage(views, {
      error: 'Sign in again to approve this device',
      statusCode: 401,
    });
  }
  if (outcome.kind === 'locked_out') {
    // [^device-authorization-grant.device.page.1]
    return renderErrorPage(views, {
      error: 'Too many login attempts',
      statusCode: 429,
    });
  }
  if (outcome.kind === 'login') {
    return withCookies(await renderDeviceLoginPage(views, {
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
    }), outcome.cookies);
  }
  if (outcome.kind === 'invalid_credentials') {
    return renderDeviceLoginPage(views, {
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'approval') {
    return withCookies(await renderDeviceApprovalPage(views, {
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
      clientId: outcome.clientId,
      scopes: outcome.scopes,
    }), outcome.cookies);
  }
  return withCookies(await renderDeviceCompletedPage(views, {
    approved: outcome.approved,
    clientId: outcome.clientId,
  }), outcome.cookies);
}

async function showDeviceVerification({ request, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(views, outcome);
}

async function submitUserCode({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request, edge));

  return respond(views, outcome);
}

async function signInDevice({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる — RFC 8628 §3.3
  const outcome = await submitDeviceLogin(deps, await deviceLoginSubmissionOf(request, edge));

  return respond(views, outcome);
}

async function decideDevice({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request, edge));

  return respond(views, outcome);
}
