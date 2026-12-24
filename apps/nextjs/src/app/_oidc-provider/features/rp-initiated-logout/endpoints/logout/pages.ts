/**
 * end_session_endpoint (OpenID Connect RP-Initiated Logout 1.0), screen routing
 * layer.
 *
 * The RP sends the user agent here (GET or POST, §2 MUST) to end the OP browser
 * session. A request whose id_token_hint verifies against this OP's keys AND
 * matches the current session's End-User logs out immediately; every other
 * request — no hint, an invalid or expired hint, a client_id that mismatches the
 * hint audience, no session, another user's session — falls to one shared
 * confirmation screen (§2 MUST; §6: an unauthenticated logout link would
 * otherwise be a denial-of-service primitive). The failure reason is never
 * disclosed: it would turn this endpoint into an oracle for session state.
 *
 * A request whose hint is valid but whose post_logout_redirect_uri is not one
 * the client registered (an added query included) is confirmed too: the OP
 * does not redirect to it (§3), and gives the End-User the chance to log out
 * of the OP all the same (§4), ending on the completed screen.
 *
 * ## Why the confirmation needs a cookie + token pair
 *
 * Approving the confirmation ends a session, so a forged cross-site POST must
 * not drive it. The confirmation screen hands this browser a fresh secret
 * twice: in an HttpOnly cookie and in the form's hidden csrf_token, and
 * /logout/approve runs only when both come back equal. The cookie also carries
 * the OP-computed post-logout redirect, so the id_token_hint is never
 * round-tripped through the HTML page.
 *
 * The handlers hold no logic: the steps of steps/, processEndSessionRequest()
 * and approveLogout(), decide which of those applies and report it as an
 * outcome (one box each of `maronn-oidc graph --detail steps --endpoint
 * logout`), and respond() (screens.ts) turns the outcome into HTTP.
 *
 * The file is named pages.ts, not page.ts: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import { endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf } from '../../request';
import { respond } from './screens';
import { approveLogout } from './steps/approve-logout';
import { processEndSessionRequest } from './steps/process-end-session-request';

// RP-Initiated Logout 1.0 §2: the OP MUST support GET and POST.
export const logoutRoute = { path: '/logout', handlers: { GET: endSessionByQuery, POST: endSessionByForm } } satisfies ProviderRoute;
export const logoutApproveRoute = { path: '/logout/approve', handlers: { POST: approve } } satisfies ProviderRoute;

/**
 * クエリのログアウトの要求を処理し、その結果で応答する（`GET /logout`）。
 *
 * `processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
async function endSessionByQuery({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, endSessionQueryRequestOf(request));

  return respond(outcome);
}

/**
 * ボディのログアウトの要求を処理し、その結果で応答する（`POST /logout`）。
 *
 * GET のクエリと同じパラメータが `application/x-www-form-urlencoded` のボディで届く（RP-Initiated Logout 1.0 §2）。
 * `processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
async function endSessionByForm({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, await endSessionFormRequestOf(request));

  return respond(outcome);
}

/**
 * 確認画面の承認を検証し、セッションを削除する（`POST /logout/approve`）。
 *
 * `approveLogout()` が、確認の Cookie（`HttpOnly`）のシークレットとフォームの `csrf_token` が一致することを確かめ、`respond()` がその結果で応答する。
 * 一致しなければ、何も削除せずに OP のエラーページを 400 で返す。
 * 一致すれば、セッションの Cookie と確認の Cookie を消し、リダイレクト先があればそこへ 302 でリダイレクトし、なければログアウトの完了画面を返す。
 * リダイレクト先は、確認画面を表示したときに決めて Cookie に入れたもので、フォームからは受け取らない。
 *
 * @spec RP-Initiated Logout 1.0 §2
 * @spec RP-Initiated Logout 1.0 §3
 */
async function approve({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [approve-logout] 確認済み: セッションを終える — RP-Initiated Logout 1.0 §2
  const outcome = await approveLogout(deps, await logoutApprovalOf(request));

  return respond(outcome);
}
