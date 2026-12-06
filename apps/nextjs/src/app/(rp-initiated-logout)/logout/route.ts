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
 * confirmation screen (§2 MUST; §7: an unauthenticated logout link would
 * otherwise be a denial-of-service primitive). The failure reason is never
 * disclosed: it would turn this endpoint into an oracle for session state.
 *
 * Deciding which — verifying id_token_hint, matching the session, resolving
 * the redirect — is the step processEndSessionRequest() of
 * _oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/, the
 * same step the Hono, Express and Fastify OPs run. These handlers only pass
 * it the dependencies of the request and the values the mappers of
 * request.ts take out of the Request (the form of a POST they read
 * themselves), and answer with respondToLogout() of screens.ts.
 *
 * ## Why the confirmation needs a cookie + token pair
 *
 * Approving the confirmation ends a session, so a forged cross-site POST must
 * not drive it. The confirmation screen hands this browser a fresh secret
 * twice: in an HttpOnly cookie and in the form's hidden csrf_token, and
 * /logout/approve runs only when both come back equal. The cookie also carries
 * the OP-computed post-logout redirect, so the id_token_hint is never
 * round-tripped through the HTML page.
 */
import { readFormFields, signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import {
  endSessionParametersOf,
  logoutCookiesOf,
} from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/request';
import { processEndSessionRequest } from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request';
import { respondToLogout } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `GET /logout` で送られたログアウトの要求を処理し、その結果を応答する。
 *
 * パラメータは URL のクエリから読み、`processEndSessionRequest()` に、依存と、ブラウザが送った `Cookie` ヘッダーとともに渡す。
 * 応答は、すぐにログアウトした結果（リダイレクトか完了画面）か、ログアウトの確認画面である。
 * 署名鍵を読み込めないときは、要求を処理せずに 503 で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return respondToLogout(
    await processEndSessionRequest(deps, endSessionParametersOf(request), logoutCookiesOf(request)),
  );
}

/**
 * `POST /logout` で送られたログアウトの要求を処理し、その結果を応答する。
 *
 * GET のクエリと同じパラメータが `application/x-www-form-urlencoded` のボディで届く（RP-Initiated Logout 1.0 §2）。
 * ボディの値のうち文字列だけを `URLSearchParams` に移し、`processEndSessionRequest()` に、依存と、ブラウザが送った `Cookie` ヘッダーとともに渡す。
 * 署名鍵を読み込めないときは、ボディを読まずに 503 で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const parameters = new URLSearchParams();
  for (const [name, value] of await readFormFields(request)) {
    if (typeof value === 'string') parameters.append(name, value);
  }
  return respondToLogout(await processEndSessionRequest(deps, parameters, logoutCookiesOf(request)));
}
