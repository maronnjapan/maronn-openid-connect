/**
 * EXPERIMENTAL — RP-Initiated Logout confirmation approve.
 *
 * Runs only for the browser that saw the confirmation screen: the HttpOnly
 * cookie and the hidden csrf_token must present the same secret (neither alone
 * is accepted). On success the session is deleted and the redirect decided when
 * the screen was shown — carried in the cookie, never in the form — is honored
 * (§3).
 *
 * The check and the deletion are the step approveLogout() of
 * _oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/, the
 * same step the Hono, Express and Fastify OPs run. This handler only passes it
 * the dependencies of the request, the Cookie header and the csrf_token of the
 * form, and answers with respondToLogout() of ../screens.ts.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { readFormFields, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { logoutCookiesOf } from '../../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/request';
import { approveLogout } from '../../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout';
import { respondToLogout } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ログアウトの確認画面の承認を処理し、その結果を応答する。
 *
 * `POST /logout/approve` のルートハンドラである。
 * フォームの `csrf_token` を読み、`approveLogout()` に、依存と、ブラウザが送った `Cookie` ヘッダーとともに渡す。
 * 確認の Cookie と `csrf_token` が一致しなければ OP のエラーページを 400 で返し、一致すれば、ログアウトしてリダイレクトするか完了画面を返す。
 * 署名鍵を読み込めないときは、フォームを読まずに 503 で応答する。
 *
 * @spec RP-Initiated Logout 1.0 §2
 * @spec RP-Initiated Logout 1.0 §3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const csrfToken = String((await readFormFields(request)).get('csrf_token') ?? '');
  return respondToLogout(await approveLogout(deps, logoutCookiesOf(request), csrfToken));
}
