/**
 * CIBA authentication device UI (CIBA Core 1.0 §7.1), screen routing layer.
 *
 * CIBA leaves the authentication device — how the user is reached and how they
 * authenticate — outside the specification. This UI is an OP-hosted page the
 * user visits themselves: sign in at /ciba, review the pending requests
 * addressed to you (client, scopes, binding_message), approve or deny. The
 * consumption device learns the outcome only by polling the token endpoint.
 *
 * All three routes of that UI are here; none of them holds logic. The steps of
 * steps/ — prepareCibaDevice(), submitCibaLogin() and submitCibaDecision() —
 * check the request and report what happened as an outcome (one box each of
 * `maronn-oidc graph --detail steps --endpoint ciba`). This file hands each
 * step the dependencies and the values of the request (the mappers of
 * ../../request.ts), and respond() (screens.ts) turns the outcome into a
 * screen.
 *
 * The file is named pages.ts, not page.ts: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import { cibaDecisionSubmissionOf, cibaDeviceRequestOf, cibaLoginSubmissionOf } from '../../request';
import { respond } from './screens';
import { prepareCibaDevice } from './steps/prepare-device';
import { submitCibaDecision } from './steps/submit-decision';
import { submitCibaLogin } from './steps/submit-login';

export const cibaRoute = { path: '/ciba', handlers: { GET: showCibaDevice } } satisfies ProviderRoute;
export const cibaLoginRoute = { path: '/ciba/login', handlers: { POST: signInCiba } } satisfies ProviderRoute;
export const cibaApproveRoute = { path: '/ciba/approve', handlers: { POST: decideCiba } } satisfies ProviderRoute;

/**
 * 保留中の一覧か、ログインフォームを返す（`GET /ciba`）。
 *
 * OP のセッションがあれば、そのユーザー宛ての保留中のリクエストの一覧を返す。
 * セッションがなければ、ログインフォームを、このブラウザに結び付けるバインディング Cookie を付けて返す。
 * どちらにするかは `prepareCibaDevice()` が決め、`respond()` がその結果を画面にする。
 */
async function showCibaDevice({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-device] 保留中のリクエストを並べるか、ログインを始める
  const outcome = await prepareCibaDevice(deps, cibaDeviceRequestOf(request));

  return respond(outcome);
}

/**
 * エンドユーザーをログインさせ、一覧の画面を返す（`POST /ciba/login`）。
 *
 * `submitCibaLogin()` が、ログイントランザクションのバインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめ、`respond()` がその結果を画面にする。
 * 成功すると、自分宛ての保留中のリクエストの一覧を、セッションの Cookie とバインディング Cookie を消す Cookie を付けて返す。
 * 検証に失敗すると 403 の OP のエラーページを、認証情報が誤っていれば残りの試行回数を添えたログインフォームを、上限に達すると 429 のエラーページを返す。
 */
async function signInCiba({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる
  const outcome = await submitCibaLogin(deps, await cibaLoginSubmissionOf(request));

  return respond(outcome);
}

/**
 * 承認か拒否をリクエストに記録し、完了画面を返す（`POST /ciba/approve`）。
 *
 * `submitCibaDecision()` が、ログインしているエンドユーザーの決定（`decision`）を保留中の CIBA の認証リクエストに記録し、`respond()` がその結果を画面にする。
 * OP のセッションがなければ 401、`decision` が `approve` でも `deny` でもなければ 400 の OP のエラーページを返す。
 * リクエストが見つからない、期限切れ、決定済み、別のユーザー宛て、`csrf_token` が一致しない、のどれかに当たると、403 の OP のエラーページを返す。
 *
 * @spec CIBA Core 1.0 §7.1
 */
async function decideCiba({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-decision] 保留中のリクエストを承認または拒否する — CIBA Core 1.0 §7.1 (authentication device)
  const outcome = await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request));

  return respond(outcome);
}
