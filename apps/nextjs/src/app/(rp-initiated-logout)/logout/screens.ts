/**
 * EXPERIMENTAL — the RP-Initiated Logout screens (RP-Initiated Logout 1.0 §2).
 *
 * The Route Handlers next to this file hold no logic: the steps of
 * _oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/ report
 * what happened as an outcome, and respond() below turns each outcome into
 * HTTP, with the cookies the outcome carries. Restyle the UI here. The
 * confirmation form must keep posting csrf_token to /logout/approve: it is
 * paired with the HttpOnly cookie the logic mints.
 */
import type { LogoutOutcome } from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome';
import { errorPage, escapeHtml, htmlResponse } from '../../_oidc-provider/pages/html';
import { redirectWithCookies } from '../../_oidc-provider/pages/respond';

/**
 * ログアウトの結果を HTTP レスポンスにして返す。
 *
 * 結果の種類ごとに、次のように応答する。
 * - `invalid_confirmation`: OP のエラーページを 400 で返す。
 * - `confirmation`: 確認画面を、結果の Cookie を付けて返す。
 * - `redirect`: 結果の `location` へ、結果の Cookie を付けて 302 でリダイレクトする。
 * - `completed`: 完了画面を、結果の Cookie を付けて返す。
 */
export function respond(outcome: LogoutOutcome): Response {
  if (outcome.kind === 'invalid_confirmation') {
    // 偽造された、リプレイされた、または期限切れの確認であり、何も削除していない。
    // ブラウザに見せる画面なので、OAuth のエラーの JSON ではなくエラーページで応答する。
    return errorPage('Invalid logout confirmation', 400);
  }
  if (outcome.kind === 'confirmation') {
    return confirmationScreen(outcome.csrfToken, outcome.cookies);
  }
  if (outcome.kind === 'redirect') {
    // 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。
    // `state` はすでに付いている。
    return redirectWithCookies(outcome.location, outcome.cookies);
  }
  return completedScreen(outcome.cookies);
}

/**
 * ログアウトの確認画面の HTML を、Cookie を付けて返す。
 *
 * 有効な `id_token_hint` がないときに出す画面で、確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
 * OP からログアウトするかを尋ねる決まった文言と、`csrf_token` を `/logout/approve` へ POST するログアウトのボタンを表示する。
 *
 * 文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない）でこの画面に来ても同じである。
 * 文言を変えると、画面からセッションの状態やヒントが通らなかった理由が分かってしまうためである。
 */
export function confirmationScreen(csrfToken: string, cookies: readonly string[]): Response {
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Log out</title></head>
<body>
  <h1>Log out</h1>
  <p>Do you want to log out of the OpenID Provider?</p>
  <p>If you did not request this, close this page.</p>
  <form method="POST" action="/logout/approve">
    <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}" />
    <button type="submit">Log out</button>
  </form>
</body>
</html>`,
    { cookies },
  );
}

/**
 * ログアウトの完了画面の HTML を、Cookie を付けて返す。
 *
 * ログアウトしたことと、ページを閉じてよいことを決まった文言で伝え、エンドユーザーやクライアントの識別子は表示しない。
 * 文言は、実際に何かを削除したかどうかによって変えない。
 * 変えると、画面からセッションがあったかどうかが分かってしまうためである。
 */
export function completedScreen(cookies: readonly string[]): Response {
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Logged out</title></head>
<body>
  <h1>Logged out</h1>
  <p>You have been logged out.</p>
  <p>You can close this page.</p>
</body>
</html>`,
    { cookies },
  );
}
