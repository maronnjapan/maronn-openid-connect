/**
 * Authorization response (screen routing layer).
 *
 * /authorize and /consent/decision end in the authorization response for the
 * client, in the response mode the request asked for (endpoints/authorize/
 * response-mode.ts): a redirect whose URL carries it, or an HTML form the
 * browser posts to the redirect URI. respondToClient() turns either into HTTP.
 * Customize the form page in html.ts (formPostPage).
 */
import type { AuthorizationResponse } from '../endpoints/authorize/response-mode';
import type { ProviderResponse } from '../http';
import { formPostPage } from './html';
import { redirectWithCookies, withCookies } from './respond';

/**
 * 認可レスポンスで応答し、指定の Cookie を設定する。
 *
 * レスポンスモードがリダイレクト（`method: 'redirect'`）なら、認可レスポンスのパラメータを含む `location` へ 302 でリダイレクトする。
 * フォームで送るモード（`method: 'form_post'`）なら、ブラウザがパラメータをリダイレクト URI へ POST するフォームの HTML（`formPostPage()`）を返す。
 * どちらの場合も、`cookies` の値ごとに `Set-Cookie` ヘッダーを付ける。
 */
export function respondToClient(response: AuthorizationResponse, cookies: readonly string[] = []): ProviderResponse {
  if (response.method === 'redirect') {
    return redirectWithCookies(response.location, cookies);
  }
  return withCookies(formPostPage(response.action, response.fields), cookies);
}
