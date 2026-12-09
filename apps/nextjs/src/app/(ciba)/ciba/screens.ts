/**
 * EXPERIMENTAL — the screens of the CIBA authentication device UI
 * (CIBA Core 1.0 §7.1).
 *
 * The Route Handlers next to this file hold no logic: the steps of
 * _oidc-provider/features/ciba/endpoints/ciba/steps/ report what happened as
 * an outcome, and respond() below turns each outcome into a screen, with the
 * cookies the outcome carries. Restyle the UI here. Keep the form actions,
 * field names and decision values: the mappers of the feature
 * (_oidc-provider/features/ciba/request.ts) read exactly those.
 */
import type { CibaOutcome, CibaPendingRequest } from '../../_oidc-provider/features/ciba/endpoints/ciba/outcome';
import { errorPage, escapeHtml, htmlResponse } from '../../_oidc-provider/pages/html';

/**
 * ステップの結果に応じた画面で応答する。
 *
 * 結果の種類（`kind`）ごとに、次の画面を返す。
 * - `error`: 結果のステータスコードの OP のエラーページ
 * - `session_required`: ログインし直すよう求める 401 のエラーページ
 * - `invalid_decision`: `invalid_request` を示す 400 のエラーページ
 * - `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
 * - `login`: ログインフォーム（結果の Cookie を設定する）
 * - `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
 * - `pending_requests`: 保留中のリクエストの一覧（結果の Cookie を設定する）
 * - `completed`: 完了画面
 */
export function respond(outcome: CibaOutcome): Response {
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'session_required') {
    return errorPage('Sign in again to review this request', 401);
  }
  if (outcome.kind === 'invalid_decision') {
    return errorPage('invalid_request', 400, 'decision must be approve or deny');
  }
  if (outcome.kind === 'locked_out') {
    // ログイントランザクションは削除されているので、このフォームからは再試行できない。
    return errorPage('Too many login attempts', 429);
  }
  if (outcome.kind === 'login') {
    return loginScreen(
      { loginTransactionId: outcome.loginTransactionId, csrfToken: outcome.csrfToken },
      outcome.cookies,
    );
  }
  if (outcome.kind === 'invalid_credentials') {
    return loginScreen({
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'pending_requests') {
    return pendingRequestsScreen(outcome.requests, outcome.cookies);
  }
  return completedScreen({ approved: outcome.approved, clientId: outcome.clientId });
}

/**
 * 認証デバイスのログインフォームを HTML で返す。
 *
 * フォームは、ユーザー名とパスワードを `/ciba/login` に送り、隠しフィールドの `login_transaction_id` と `csrf_token` も一緒に送る。
 * `params.error` があれば、フォームの上にエラーと、`remainingAttempts` があれば残りの試行回数を表示する。
 * `cookies`（ログイントランザクションのバインディング Cookie など）は、`Set-Cookie` ヘッダーとして付ける。
 */
export function loginScreen(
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
 * `requests` は、ステップが取得した、エンドユーザー宛ての保留中のリクエストである。
 * スコープは、このエンドユーザーに許可できるものだけに絞られている。
 * リクエストがなければ、保留中のリクエストがないことだけを表示する。
 * `cookies` は、`Set-Cookie` ヘッダーとして付ける。
 *
 * `binding_message` は、承認する前にリクエストを始めたデバイスの表示と見比べられるよう、もう一度表示する（CIBA Core 1.0 §7.1）。
 * クライアントが送った文字列なので、ほかの値と同じくエスケープする。
 * 拒否のボタンは、承認のボタンと同じ目立ち方で表示する。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export function pendingRequestsScreen(
  requests: readonly CibaPendingRequest[],
  cookies: readonly string[] = [],
): Response {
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
export function completedScreen(params: { approved: boolean; clientId: string }): Response {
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
