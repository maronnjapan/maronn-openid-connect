/**
 * EXPERIMENTAL — device verification UI (RFC 8628 §3.3), screen routing layer.
 *
 * The end user opens /device on a second device, types the user_code the first
 * device is showing, signs in, and approves or denies. All four routes of that
 * UI are here; none of them holds logic. The steps of steps/ —
 * submitDeviceUserCode(), submitDeviceLogin() and submitDeviceDecision() —
 * check the request and report what happened as an outcome (one box each of
 * `maronn-oidc graph --detail steps --endpoint device`). This file hands each
 * step the dependencies and the values of the request (the mappers of
 * ../../request.ts), and respond() (screens.ts) turns the outcome into a
 * screen. The device learns the outcome by polling the token endpoint.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 *
 * The file is named pages.ts, not page.ts: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import {
  deviceDecisionSubmissionOf,
  deviceLoginSubmissionOf,
  deviceUserCodeQueryOf,
  deviceUserCodeSubmissionOf,
} from '../../request';
import { respond } from './screens';
import { prepareDeviceUserCodeForm } from './steps/prepare-user-code-form';
import { submitDeviceDecision } from './steps/submit-decision';
import { submitDeviceLogin } from './steps/submit-login';
import { submitDeviceUserCode } from './steps/submit-user-code';

export const deviceRoute = { path: '/device', handlers: { GET: showDeviceVerification, POST: submitUserCode } } satisfies ProviderRoute;
export const deviceLoginRoute = { path: '/device/login', handlers: { POST: signInDevice } } satisfies ProviderRoute;
export const deviceApproveRoute = { path: '/device/approve', handlers: { POST: decideDevice } } satisfies ProviderRoute;

/**
 * ユーザーコードの入力フォームを HTML で返す（`GET /device`）。
 *
 * ログインを求めず、何も書き込まない。
 * クエリの `user_code`（`verification_uri_complete` に付いている）は入力欄に入れるだけで、照合はフォームを送信するまで行わない。
 * そのため、`verification_uri_complete` を開いただけでは、コードが使われることも、コードがあるかどうかがわかることもない。
 *
 * @spec RFC 8628 §3.3
 * @spec RFC 8628 §3.3.1
 */
async function showDeviceVerification({ request }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(outcome);
}

/**
 * ユーザーコードを照合し、ログインか承認の画面を返す（`POST /device`）。
 *
 * `submitDeviceUserCode()` が、送られた `user_code` を保留中のレコードと照合し、`respond()` がその結果を画面にする。
 * 一致しなければ、照合に失敗した旨を添えた入力フォームを 400 で返す。
 * 一致すれば、OP のセッションがあれば承認画面を、なければログインフォームを、どちらもこのブラウザに結び付けるバインディング Cookie を付けて返す。
 *
 * @spec RFC 8628 §3.3
 */
async function submitUserCode({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request));

  return respond(outcome);
}

/**
 * エンドユーザーをログインさせ、承認画面を返す（`POST /device/login`）。
 *
 * `submitDeviceLogin()` が、`user_code`、バインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめ、`respond()` がその結果を画面にする。
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * バインディング Cookie か `csrf_token` がないか一致しなければ、403 の OP のエラーページを返す。
 * 認証情報が誤っていれば残りの試行回数を添えたログインフォームを、上限に達すると 429 のエラーページを返す。
 * 成功すると、デバイスの承認画面を、セッションの Cookie を付けて返す。
 *
 * @spec RFC 8628 §3.3
 */
async function signInDevice({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる — RFC 8628 §3.3
  const outcome = await submitDeviceLogin(deps, await deviceLoginSubmissionOf(request));

  return respond(outcome);
}

/**
 * 承認か拒否をレコードに記録し、完了画面を返す（`POST /device/approve`）。
 *
 * `submitDeviceDecision()` が、送られた `user_code` のデバイスについてエンドユーザーの決定（`decision`）を記録し、`respond()` がその結果を画面にする。
 * 承認でも拒否でも、バインディング Cookie を消す Cookie を付けて、デバイスに戻るよう伝える完了画面を返す。
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * OP のセッションがなければ 401、バインディング Cookie か `csrf_token` がないか一致しなければ 403、承認か拒否の前にレコードが決定済みになっていたときは 400 の OP のエラーページを返す。
 *
 * @spec RFC 8628 §3.3
 */
async function decideDevice({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request));

  return respond(outcome);
}
