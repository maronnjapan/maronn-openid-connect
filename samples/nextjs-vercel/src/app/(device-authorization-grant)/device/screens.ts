/**
 * EXPERIMENTAL — the screens of the device verification UI (RFC 8628 §3.3).
 *
 * The steps of _oidc-provider/features/device-authorization-grant/endpoints/device/
 * decide what comes next and return it as an outcome; respondToDevice() turns
 * that outcome into the Response of the Route Handlers of POST /device,
 * /device/login and /device/approve: a screen or the OP's error page, with
 * the cookies the outcome carries. GET /device answers verificationScreen().
 *
 * Restyle the UI here. Keep the form actions, field names and decision values:
 * the Route Handlers next to this file read exactly those.
 */
import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { errorPage, escapeHtml, htmlResponse } from '../../_oidc-provider/html';
import type { DeviceOutcome } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device/outcome';

/**
 * デバイスの検証の結果を HTTP レスポンスにして返す。
 *
 * 結果の種類（`kind`）ごとに、次のように応答する。
 * - `invalid_user_code`: 照合に失敗した旨を添えた入力フォームを 400 で返す。
 * - `error`: OP のエラーページを、結果のステータスコードで返す。
 * - `session_required`: ログインし直すよう求める OP のエラーページを 401 で返す。
 * - `locked_out`: 試行回数が多すぎることを示す OP のエラーページを 429 で返す。
 * - `login`: ログインフォームを、結果の Cookie を付けて返す。
 * - `invalid_credentials`: エラーと残りの試行回数を添えたログインフォームを返す。
 * - `approval`: 承認と拒否の画面を、結果の Cookie を付けて返す。
 * - `completed`: 完了画面を、結果の Cookie を付けて返す。
 *
 * @spec RFC 8628 §3.3
 */
export function respondToDevice(outcome: DeviceOutcome): Response {
  if (outcome.kind === 'invalid_user_code') return invalidUserCodeScreen(outcome.userCode);
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'session_required') return errorPage('Sign in again to approve this device', 401);
  if (outcome.kind === 'locked_out') {
    // レコードは拒否の状態になったので、デバイスは次のポーリングで `access_denied` を受け取る。
    return errorPage('Too many login attempts', 429);
  }
  if (outcome.kind === 'login') {
    return loginScreen({ userCode: outcome.userCode, csrfToken: outcome.csrfToken }, outcome.cookies);
  }
  if (outcome.kind === 'invalid_credentials') {
    return loginScreen({
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'approval') {
    return approvalScreen(
      {
        userCode: outcome.userCode,
        csrfToken: outcome.csrfToken,
        clientId: outcome.clientId,
        scopes: outcome.scopes,
      },
      outcome.cookies,
    );
  }
  return completedScreen({ approved: outcome.approved, clientId: outcome.clientId }, outcome.cookies);
}

/**
 * ユーザーコードの入力フォームを HTML で返す。
 *
 * フォームは、入力された `user_code` を `/device` に送る。
 * `userCode` は入力欄に入れておく。
 * `userCode` はクエリか前の送信から来る信頼できない値なので、エスケープしてから埋め込む。
 * `error` があればフォームの上に表示し、ステータスを 400 にする（なければ 200）。
 *
 * @spec RFC 8628 §3.3
 */
export function verificationScreen(userCode: string, error?: string): Response {
  const errorHtml = error ? `<p style="color: red;">${escapeHtml(error)}</p>` : '';
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Device Activation</title></head>
<body>
  <h1>Device Activation</h1>
  <p>Enter the code shown on your device.</p>
  ${errorHtml}
  <form method="POST" action="/device">
    <div>
      <label for="user_code">Code:</label>
      <input type="text" id="user_code" name="user_code" value="${escapeHtml(userCode)}" required />
    </div>
    <button type="submit">Continue</button>
  </form>
</body>
</html>`,
    { status: error ? 400 : 200 },
  );
}

/**
 * 入力フォームを、照合に失敗した旨を添えて 400 で返す。
 *
 * 入力欄には `userCode` を残し、失敗の文言には `INVALID_USER_CODE_MESSAGE` を使う。
 * 文言は、未知のコード、期限切れのコード、使用済みのコードのどれでも同じで、理由を示さない。
 * 区別できると、応答そのものからどのコードが存在するかがわかってしまうためである（RFC 8628 §5.1）。
 *
 * @spec RFC 8628 §5.1
 */
function invalidUserCodeScreen(userCode: string): Response {
  return verificationScreen(userCode, INVALID_USER_CODE_MESSAGE);
}

/**
 * デバイスフローのログインフォームを HTML で返す。
 *
 * 承認しようとしているデバイスのユーザーコードを表示し、ユーザー名とパスワードを `/device/login` に送るフォームを置く。
 * フォームは、隠しフィールドの `user_code` と `csrf_token` も一緒に送る。
 * `params.error` があれば、フォームの上にエラーと、`remainingAttempts` があれば残りの試行回数を表示する。
 * `cookies`（バインディング Cookie など）は、`Set-Cookie` ヘッダーとして付ける。
 */
function loginScreen(
  params: { userCode: string; csrfToken: string; error?: string; remainingAttempts?: number },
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
<head><title>Login</title></head>
<body>
  <h1>Login</h1>
  <p>Activating device code <strong>${escapeHtml(params.userCode)}</strong></p>
  ${errorHtml}
  <form method="POST" action="/device/login">
    <input type="hidden" name="user_code" value="${escapeHtml(params.userCode)}" />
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
 * 承認と拒否の画面を HTML で返す。
 *
 * ユーザーコード、クライアント、要求されたスコープを表示し、承認と拒否のボタンで `decision`、`user_code`、`csrf_token` を `/device/approve` に送る。
 * `cookies`（バインディング Cookie や OP のセッションの Cookie）は、`Set-Cookie` ヘッダーとして付ける。
 *
 * ユーザーコードをもう一度表示するのは、エンドユーザーが手元のデバイスの表示と見比べられるようにするためである（RFC 8628 §5.4）。
 * 他人のデバイスを承認するよう誘導される攻撃に対しては、この見比べが唯一の防御になる。
 *
 * @spec RFC 8628 §5.4
 */
function approvalScreen(
  params: { userCode: string; csrfToken: string; clientId: string; scopes: readonly string[] },
  cookies: readonly string[] = [],
): Response {
  const scopeListHtml = params.scopes.map((scope) => `    <li>${escapeHtml(scope)}</li>`).join('\n');
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Authorize Device</title></head>
<body>
  <h1>Authorize Device</h1>
  <p>Confirm that your device is showing this code: <strong>${escapeHtml(params.userCode)}</strong></p>
  <p>Do not continue if the code does not match.</p>
  <p>Client <strong>${escapeHtml(params.clientId)}</strong> is requesting access to the following scopes:</p>
  <ul>
${scopeListHtml}
  </ul>
  <form method="POST" action="/device/approve">
    <input type="hidden" name="user_code" value="${escapeHtml(params.userCode)}" />
    <input type="hidden" name="csrf_token" value="${escapeHtml(params.csrfToken)}" />
    <button type="submit" name="decision" value="approve">Approve</button>
    <button type="submit" name="decision" value="deny">Deny</button>
  </form>
</body>
</html>`,
    { cookies },
  );
}

/**
 * デバイスに戻るよう伝える完了画面を HTML で返す。
 *
 * エンドユーザーがクライアントを承認したか拒否したかと、このページを閉じてデバイスに戻ってよいことを表示する。
 * `cookies`（バインディング Cookie を消す Cookie）は、`Set-Cookie` ヘッダーとして付ける。
 */
function completedScreen(
  params: { approved: boolean; clientId: string },
  cookies: readonly string[] = [],
): Response {
  const outcome = params.approved
    ? `<p>You approved <strong>${escapeHtml(params.clientId)}</strong>.</p>`
    : `<p>You denied <strong>${escapeHtml(params.clientId)}</strong>.</p>`;
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Device Activation</title></head>
<body>
  <h1>Device Activation</h1>
${outcome}
  <p>You can close this page and go back to your device.</p>
</body>
</html>`,
    { cookies },
  );
}
