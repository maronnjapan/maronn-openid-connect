/**
 * EXPERIMENTAL — end_session_endpoint (OpenID Connect RP-Initiated Logout 1.0).
 *
 * Generated because the OP was created with `--enable rp-initiated-logout`.
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a
 * breaking way between releases. Do not build production code on it without
 * pinning the version.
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
 * The handlers hold no logic: the process-end-session-request step decides
 * which of those applies and reports it as an outcome, and respond()
 * (screens.ts) turns the outcome into HTTP.
 */
import { processEndSessionRequest } from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request';
import { endSessionFormRequestOf, endSessionQueryRequestOf } from '../../_oidc-provider/features/rp-initiated-logout/request';
import { signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { respond } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * クエリのログアウトの要求を処理し、その結果で応答する。
 *
 * `GET /logout` の処理である（OP は GET と POST の両方を受け付ける。RP-Initiated Logout 1.0 §2）。
 * `processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await processEndSessionRequest(deps, endSessionQueryRequestOf(request)));
}

/**
 * ボディのログアウトの要求を処理し、その結果で応答する。
 *
 * `POST /logout` では、GET のクエリと同じパラメータが `application/x-www-form-urlencoded` のボディで届く（RP-Initiated Logout 1.0 §2）。
 * `processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await processEndSessionRequest(deps, await endSessionFormRequestOf(request)));
}
