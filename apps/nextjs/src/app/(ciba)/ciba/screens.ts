/**
 * EXPERIMENTAL — the screens of the CIBA authentication device UI
 * (CIBA Core 1.0 §7.1).
 *
 * The steps of _oidc-provider/features/ciba/endpoints/ciba/ decide what comes
 * next and return it as an outcome; respondToCiba() turns that outcome into
 * the Response of the Route Handlers of GET /ciba, POST /ciba/login and POST
 * /ciba/approve: a screen or the OP's error page, with the cookies the
 * outcome carries.
 *
 * Restyle the UI here. Keep the form actions, field names and decision values:
 * the Route Handlers next to this file read exactly those.
 */
import { errorPage, escapeHtml, htmlResponse } from '../../_oidc-provider/html';
import type { CibaOutcome, CibaPendingRequest } from '../../_oidc-provider/features/ciba/endpoints/ciba/outcome';

/**
 * 認証デバイスの UI の結果を HTTP レスポンスにして返す。
 *
 * 結果の種類（`kind`）ごとに、次のように応答する。
 * - `error`: OP のエラーページを、結果のステータスコードで返す。
 * - `session_required`: ログインし直すよう求める OP のエラーページを 401 で返す。
 * - `invalid_decision`: `decision` が `approve` でも `deny` でもないことを示す OP のエラーページを 400 で返す。
 * - `locked_out`: 試行回数が多すぎることを示す OP のエラーページを 429 で返す。
 * - `login`: ログインフォームを、結果の Cookie を付けて返す。
 * - `invalid_credentials`: エラーと残りの試行回数を添えたログインフォームを返す。
 * - `pending_requests`: 保留中のリクエストの一覧を、結果の Cookie を付けて返す。
 * - `completed`: 完了画面を返す。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export function respondToCiba(outcome: CibaOutcome): Response {
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'session_required') return errorPage('Sign in again to review this request', 401);
  if (outcome.kind === 'invalid_decision') return errorPage('invalid_request', 400, 'decision must be approve or deny');
  if (outcome.kind === 'locked_out') {
    // ログイントランザクションは削除されたので、このフォームからは再試行できない。
    return errorPage('Too many login attempts', 429);
  }
  if (outcome.kind === 'login') {
    return loginScreen({ loginTransactionId: outcome.loginTransactionId, csrfToken: outcome.csrfToken }, outcome.cookies);
  }
  if (outcome.kind === 'invalid_credentials') {
    return loginScreen({
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'pending_requests') return pendingRequestsScreen(outcome.requests, outcome.cookies);
  return completedScreen({ approved: outcome.approved, clientId: outcome.clientId });
}

/**
 * 認証デバイスのログインフォームを HTML で返す。
 *
 * フォームは、ユーザー名とパスワードを `/ciba/login` に送り、隠しフィールドの `login_transaction_id` と `csrf_token` も一緒に送る。
 * `params.error` があれば、フォームの上にエラーと、`remainingAttempts` があれば残りの試行回数を表示する。
 * `cookies`（ログイントランザクションのバインディング Cookie など）は、`Set-Cookie` ヘッダーとして付ける。
 */
function loginScreen(
  params: { loginTransactionId: string; csrfToken: string; error?: string; remainingAttempts?: number },
  cookies: readonly string[] = [],
): Response {
  const errorHtml = params.error
    ? `<p style="color: red;">${escapeHtml(params.error)}${
        params.remainingAttempts !== undefined
          ? `. Attempts remaining: ${params.remainingAttempts}`
          : ''
      }</p>`
    : '';
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Sign in</title></head>
<body>
  <h1>Sign in</h1>
  <p>Sign in to review sign-in requests sent to you.</p>
  ${errorHtml}
  <form method="POST" action="/ciba/login">
    <input type="hidden" name="login_transaction_id" value="${escapeHtml(params.loginTransactionId)}" />
    <input type="hidden" name="csrf_token" value="${escapeHtml(params.csrfToken)}" />
    <div>
      <label for="username">Username:</label>
      <input type="text" id="username" name="username" required />
    </div>
    <div>
      <label for="password">Password:</label>
      <input type="password" id="password" name="password" required />
    </div>
    <button type="submit">Login</button>
  </form>
</body>
</html>`,
    { cookies },
  );
}

/**
 * 保留中のリクエストの一覧を HTML で返す。
 *
 * `requests` は、ステップが `listPendingRequests()` で作った一覧である。
 * リクエストごとに、許可できるスコープ、残りの秒数、新しく作り直した `csrf_token` を持つ。
 * CSRF トークンを渡すのはこの一覧だけで、一覧を返すのは OP のセッションがあるとき（ログインした直後を含む）だけである。
 * リクエストがなければ、保留中のリクエストがないことだけを表示する。
 * `cookies` は、`Set-Cookie` ヘッダーとして付ける。
 *
 * `binding_message` は、承認する前にリクエストを始めたデバイスの表示と見比べられるよう、もう一度表示する（CIBA Core 1.0 §7.1）。
 * クライアントが送った文字列なので、ほかの値と同じくエスケープする。
 * 拒否のボタンは、承認のボタンと同じ目立ち方で表示する。
 *
 * @spec CIBA Core 1.0 §7.1
 */
function pendingRequestsScreen(requests: readonly CibaPendingRequest[], cookies: readonly string[] = []): Response {
  if (requests.length === 0) {
    return htmlResponse(
      `<!DOCTYPE html>
<html>
<head><title>Sign-in Requests</title></head>
<body>
  <h1>Sign-in Requests</h1>
  <p>No pending sign-in requests.</p>
</body>
</html>`,
      { cookies },
    );
  }

  const requestListHtml = requests
    .map((request) => {
      const scopeListHtml = request.scopes
        .map((scope) => `      <li>${escapeHtml(scope)}</li>`)
        .join('\n');
      const bindingMessageHtml = request.bindingMessage
        ? `    <p>Confirm that your device is showing this message: <strong>${escapeHtml(request.bindingMessage)}</strong></p>\n`
        : '';
      return `  <section>
    <p>Client <strong>${escapeHtml(request.clientId)}</strong> is requesting access to the following scopes:</p>
    <ul>
${scopeListHtml}
    </ul>
${bindingMessageHtml}    <p>This request expires in ${request.expiresInSeconds} seconds.</p>
    <form method="POST" action="/ciba/approve">
      <input type="hidden" name="auth_req_id" value="${escapeHtml(request.authReqId)}" />
      <input type="hidden" name="csrf_token" value="${escapeHtml(request.csrfToken)}" />
      <button type="submit" name="decision" value="approve">Approve</button>
      <button type="submit" name="decision" value="deny">Deny</button>
    </form>
  </section>`;
    })
    .join('\n');

  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Sign-in Requests</title></head>
<body>
  <h1>Sign-in Requests</h1>
  <p>Only approve a request you started yourself on another device.</p>
${requestListHtml}
</body>
</html>`,
    { cookies },
  );
}

/**
 * 承認か拒否を記録した後の完了画面を HTML で返す。
 *
 * エンドユーザーがクライアントを承認したか拒否したかと、このページを閉じてデバイスに戻ってよいことを表示する。
 */
function completedScreen(params: { approved: boolean; clientId: string }): Response {
  const outcome = params.approved
    ? `<p>You approved <strong>${escapeHtml(params.clientId)}</strong>.</p>`
    : `<p>You denied <strong>${escapeHtml(params.clientId)}</strong>.</p>`;
  return htmlResponse(`<!DOCTYPE html>
<html>
<head><title>Sign-in Requests</title></head>
<body>
  <h1>Sign-in Requests</h1>
${outcome}
  <p>You can close this page and go back to your device.</p>
</body>
</html>`);
}
