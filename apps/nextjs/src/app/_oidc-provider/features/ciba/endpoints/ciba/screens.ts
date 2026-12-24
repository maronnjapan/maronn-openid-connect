import type { CibaOutcome, CibaPendingRequest } from './outcome';
import type { ProviderResponse } from '../../../../http';
import { errorPage, escapeHtml, htmlResponse } from '../../../../pages/html';

export function respond(outcome: CibaOutcome): ProviderResponse {
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'session_required') {
    return errorPage('Sign in again to review this request', 401);
  }
  if (outcome.kind === 'invalid_decision') {
    return errorPage('invalid_request', 400, 'decision must be approve or deny');
  }
  if (outcome.kind === 'locked_out') {
    // [^nextjs.ciba.ciba.screens.1]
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

export function loginScreen(
  params: { loginTransactionId: string; csrfToken: string; error?: string; remainingAttempts?: number },
  cookies: readonly string[] = [],
): ProviderResponse {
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

export function pendingRequestsScreen(
  requests: readonly CibaPendingRequest[],
  cookies: readonly string[] = [],
): ProviderResponse {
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

export function completedScreen(params: { approved: boolean; clientId: string }): ProviderResponse {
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
