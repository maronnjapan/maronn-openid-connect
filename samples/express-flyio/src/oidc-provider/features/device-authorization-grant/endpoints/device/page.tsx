/** @jsxImportSource hono/jsx */
/**
 * EXPERIMENTAL — Device Authorization Grant verification screens
 * (RFC 8628 §3.3), screen routing layer.
 *
 * The end user opens /device on a second device, types the user_code the first
 * device is showing, signs in, and approves or denies. All four routes of that
 * UI are here; none of them holds logic. The steps of steps/ —
 * submitDeviceUserCode(), submitDeviceLogin() and submitDeviceDecision() —
 * match the code, mint the browser binding, check the credentials and record
 * the decision, and report what happened as an outcome (one box each of
 * `maronn-oidc graph --detail steps --endpoint device`). This file hands each
 * step the dependencies (ScreenInput) and the values of the request
 * (the mappers of ../../request.ts), and turns each outcome into a screen,
 * with the cookies the outcome carries. To customize the device UI, edit this
 * file or the views in ../../views.tsx; the steps never have to change.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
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

/**
 * ユーザーコードの入力フォームを HTML で返す。
 *
 * ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 *
 * @spec RFC 8628 §3.3
 */
export function renderDeviceVerificationPage(
  views: Views,
  params: DeviceVerificationPageParams,
): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceVerificationPage {...params} />);
}

/**
 * 入力フォームを、照合に失敗した旨を添えて 400 で返す。
 *
 * 入力欄には `userCode` を残し、失敗の文言には `INVALID_USER_CODE_MESSAGE` を使う。
 * 文言は、未知のコード、期限切れのコード、使用済みのコードのどれでも同じで、理由を示さない。
 * 区別できると、応答そのものからどのコードが存在するかがわかってしまうためである（RFC 8628 §5.1）。
 *
 * @spec RFC 8628 §5.1
 */
export function renderInvalidUserCode(views: Views, userCode: string): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(
    <screens.deviceVerificationPage userCode={userCode} error={INVALID_USER_CODE_MESSAGE} />,
    { status: 400 },
  );
}

/**
 * デバイスフローのログインフォームを HTML で返す。
 *
 * ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 */
export function renderDeviceLoginPage(views: Views, params: DeviceLoginPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceLoginPage {...params} />);
}

/**
 * 承認と拒否の画面を HTML で返す。
 *
 * ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 * 既定のビューは、デバイスの表示と見比べられるよう、ユーザーコードをもう一度表示する（RFC 8628 §5.4）。
 *
 * @spec RFC 8628 §5.4
 */
export function renderDeviceApprovalPage(views: Views, params: DeviceApprovalPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceApprovalPage {...params} />);
}

/**
 * デバイスに戻るよう伝える完了画面を HTML で返す。
 *
 * ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 */
export function renderDeviceCompletedPage(views: Views, params: DeviceCompletedPageParams): Promise<ProviderResponse> {
  const screens = deviceViews(views);
  return renderView(<screens.deviceCompletedPage {...params} />);
}

/**
 * ステップの結果に応じた画面で応答する。
 *
 * 結果の種類（`kind`）ごとに、次の画面を返す。
 * - `code_entry`: ユーザーコードの入力フォーム
 * - `invalid_user_code`: 照合に失敗した旨を添えた 400 の入力フォーム
 * - `error`: 結果のステータスコードの OP のエラーページ
 * - `session_required`: ログインし直すよう求める 401 のエラーページ
 * - `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
 * - `login`: ログインフォーム（結果の Cookie を設定する）
 * - `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
 * - `approval`: 承認と拒否の画面（結果の Cookie を設定する）
 * - `completed`: 完了画面（結果の Cookie を設定する）
 */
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
    // レコードは拒否の状態になったので、デバイスは次のポーリングで `access_denied` を受け取る。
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

/**
 * ユーザーコードの入力フォームを返す（`GET /device`）。
 *
 * クエリに `user_code`（`verification_uri_complete`）があれば、入力欄にあらかじめ入れる。
 * フォームが送られるまで何も調べず、何も書き換えないので、この URL を開くだけでは、コードは使われず、有効かどうかも分からない。
 *
 * @spec RFC 8628 §3.3.1
 */
async function showDeviceVerification({ request, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(views, outcome);
}

/** 送られたユーザーコードを照合し、次の画面で応答する（`POST /device`）。 */
async function submitUserCode({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request));

  return respond(views, outcome);
}

/** 送られたログインフォームで認証し、次の画面で応答する（`POST /device/login`）。 */
async function signInDevice({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる — RFC 8628 §3.3
  const outcome = await submitDeviceLogin(deps, await deviceLoginSubmissionOf(request));

  return respond(views, outcome);
}

/** 送られた承認か拒否を記録し、完了画面で応答する（`POST /device/approve`）。 */
async function decideDevice({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request));

  return respond(views, outcome);
}
