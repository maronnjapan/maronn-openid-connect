/**
 * EXPERIMENTAL — the RP-Initiated Logout screens (RP-Initiated Logout 1.0 §2).
 *
 * The Route Handlers next to this file hold no logic: the steps of
 * _oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/ report
 * what happened as an outcome, and respond() below turns each outcome into
 * HTTP, with the cookies the outcome carries. Restyle the UI here. The
 * confirmation form must keep posting csrf_token to /logout/approve: it is
 * paired with the HttpOnly cookie the logic mints.
 *
 * When the clients of the ended session registered front-channel logout URIs
 * (OIDC Front-Channel Logout 1.0 §3), the redirect and the completed screen
 * become a page that opens them in hidden iframes, and then goes to the
 * redirect target by script or says the End-User is logged out.
 */
import type { LogoutOutcome } from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome';
import {
  postLogoutRedirectScript,
  scriptRedirectTargetOf,
} from '../../_oidc-provider/features/rp-initiated-logout/redirect-script';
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
 *
 * `redirect` と `completed` の結果にフロントチャネルのログアウトの URI があるときは、代わりに、その URI を iframe で開く画面（`logoutNotificationScreen()`）を、結果の Cookie を付けて 200 で返す。
 * `redirect` なら、その画面がスクリプトで `location` へ移る。
 * ただし、`location` のスキームが `javascript:` などの危険なものなら、画面は `location` へ移らず、完了画面と同じ文言を出す（`scriptRedirectTargetOf()`）。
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
    if (outcome.frontchannelLogoutUris.length > 0) {
      // RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。
      // 302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移る。
      // 危険なスキームの戻り先は、スクリプトとリンクに置かない（OP のオリジンでスクリプトが動くため）。
      return logoutNotificationScreen(
        outcome.frontchannelLogoutUris,
        scriptRedirectTargetOf(outcome.location),
        outcome.cookies,
      );
    }
    // 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。
    // `state` はすでに付いている。
    return redirectWithCookies(outcome.location, outcome.cookies);
  }
  if (outcome.frontchannelLogoutUris.length > 0) {
    return logoutNotificationScreen(outcome.frontchannelLogoutUris, undefined, outcome.cookies);
  }
  return completedScreen(outcome.cookies);
}

/**
 * ログアウトの確認画面の HTML を、Cookie を付けて返す。
 *
 * 現在のセッションのエンドユーザーを示す有効な `id_token_hint` がないときに出す画面で、そのときの確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
 * 送られた `post_logout_redirect_uri` をクライアントが登録していないときは、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出す（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）。
 * この経路では、承認の後はリダイレクトせずに完了画面を出す。
 * OP からログアウトするかを尋ねる決まった文言と、`csrf_token` を `/logout/approve` へ POST するログアウトのボタンを表示する。
 *
 * 文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない、送られた `post_logout_redirect_uri` をクライアントが登録していない）でこの画面に来ても同じである。
 * 文言を変えると、画面からセッションの状態や、すぐにログアウトしなかった理由が分かってしまうためである。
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

/**
 * RP のログアウトの URI を見えない iframe で開く画面の HTML を、Cookie を付けて返す。
 *
 * URI ごとに `hidden` の iframe を一つ置く。
 * `redirectTo` があれば、ウィンドウの `load`（iframe を読み終えた後）か 5 秒後の早いほうで、スクリプトがそこへ移る（`postLogoutRedirectScript()`）。
 * スクリプトが動かないブラウザのために、`noscript` の中に `redirectTo` へのリンクを置く。
 * `redirectTo` がなければ、完了画面と同じ文言を出し、iframe を並べる。
 * URI と `redirectTo` は `escapeHtml()` でエスケープして属性に置くので、URI の文字で HTML が壊れない。
 * 送信のボタンは置かない。
 * Hono の雛形の `views.tsx` の `defaultLogoutNotificationPage()` と同じ画面である。
 *
 * レスポンスには `Referrer-Policy: no-referrer` を付ける。
 * この画面の URL は `/logout?id_token_hint=...` のことがあり、ブラウザの既定のポリシーによっては、iframe で開くほかの RP の URI や戻り先へ、その URL が `Referer` で送られてしまう。
 * Hono の雛形の `renderLogoutNotificationPage()` も同じヘッダーを付ける。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec RP-Initiated Logout 1.0 §3
 */
export function logoutNotificationScreen(
  frontchannelLogoutUris: readonly string[],
  redirectTo: string | undefined,
  cookies: readonly string[],
): Response {
  const headers = { 'Referrer-Policy': 'no-referrer' };
  const iframes = frontchannelLogoutUris
    .map((uri) => `  <iframe hidden src="${escapeHtml(uri)}"></iframe>\n`)
    .join('');
  if (redirectTo === undefined) {
    return htmlResponse(
      `<!DOCTYPE html>
<html>
<head><title>Logged out</title></head>
<body>
  <h1>Logged out</h1>
  <p>You have been logged out.</p>
  <p>You can close this page.</p>
${iframes}</body>
</html>`,
      { cookies, headers },
    );
  }
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Logging out</title></head>
<body>
  <h1>Logging out</h1>
${iframes}  <noscript><p><a href="${escapeHtml(redirectTo)}">Continue</a></p></noscript>
  ${postLogoutRedirectScript(redirectTo)}
</body>
</html>`,
    { cookies, headers },
  );
}
