/**
 * EXPERIMENTAL — RP-Initiated Logout confirmation approve.
 *
 * Runs only for the browser that saw the confirmation screen: the HttpOnly
 * cookie and the hidden csrf_token must present the same secret (neither alone
 * is accepted). On success the session is deleted and the redirect decided when
 * the screen was shown — carried in the cookie, never in the form — is honored
 * (§3).
 *
 * The handler holds no logic: the approve-logout step checks the pair and
 * reports what happened as an outcome, and respond() (../screens.ts) turns the
 * outcome into HTTP.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { approveLogout } from '../../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout';
import { logoutApprovalOf } from '../../../_oidc-provider/features/rp-initiated-logout/request';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respond } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 確認画面の承認を検証し、セッションを削除する。
 *
 * `POST /logout/approve` のルートハンドラである。
 * `approveLogout()` が、確認の Cookie（`HttpOnly`）のシークレットとフォームの `csrf_token` が一致することを確かめ、`respond()` がその結果で応答する。
 * 一致しなければ、何も削除せずに OP のエラーページを 400 で返す。
 * 一致すれば、セッションの Cookie と確認の Cookie を消し、リダイレクト先があればそこへ 302 でリダイレクトし、なければログアウトの完了画面を返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 * @spec RP-Initiated Logout 1.0 §3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await approveLogout(deps, await logoutApprovalOf(request)));
}
