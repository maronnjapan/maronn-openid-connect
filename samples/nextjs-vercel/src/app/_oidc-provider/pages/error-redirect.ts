/**
 * The way to the OP's error page (app/oidc-error).
 *
 * An error that must not reach the client stays on the OP (OIDC Core 1.0
 * §3.1.2.2): the endpoints of the authorization flow send the browser to that
 * page with the error in the query.
 */
import { redirectWithCookies } from './respond';

/**
 * エラーをクエリに入れたエラー画面のパスを返す。
 *
 * 返すのは OP のエラー画面（`app/oidc-error`）の `/oidc-error?error=…` の形のパスで、`errorDescription` があれば `error_description` も入れる。
 */
export function errorPagePath(error: string, errorDescription?: string): string {
  const query = new URLSearchParams({ error });
  if (errorDescription) query.set('error_description', errorDescription);
  return '/oidc-error?' + query.toString();
}

/**
 * OP のエラー画面へ 303 でリダイレクトする。
 *
 * クライアントへ返さずに OP にとどめるエラーに使う。
 * 303 なので、POST のあとでもブラウザはエラー画面を GET で取得する。
 * URL は `issuer`（設定の `issuer`）の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。
 * `cookies` の値ごとに `Set-Cookie` ヘッダーを一つ付ける。
 */
export function redirectToErrorPage(
  issuer: string,
  error: string,
  errorDescription?: string,
  cookies: readonly string[] = [],
): Response {
  return redirectWithCookies(new URL(errorPagePath(error, errorDescription), issuer).toString(), cookies, 303);
}
