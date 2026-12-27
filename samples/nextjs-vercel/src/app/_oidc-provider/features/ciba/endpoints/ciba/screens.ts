import type { ProviderConfig } from '../../../../config';
import { buildTransactionPath } from '../../../../core';
import type { CibaOutcome, CibaPendingRequest } from './outcome';
import type { ProviderResponse } from '../../../../http';
import { errorPage, escapeHtml, htmlResponse } from '../../../../pages/html';
import { redirectWithCookies } from '../../../../pages/respond';

export function respond(config: ProviderConfig, outcome: CibaOutcome): ProviderResponse {
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'invalid_decision') {
    return errorPage('invalid_request', 400, 'decision must be approve or deny');
  }
  if (outcome.kind === 'login') {
    const loginUrl = new URL(buildTransactionPath('/login', outcome.transactionId), config.issuer).toString();
    return redirectWithCookies(loginUrl, outcome.cookies);
  }
  if (outcome.kind === 'pending_requests') return pendingRequestsScreen(outcome.requests);
  return completedScreen({ approved: outcome.approved, clientId: outcome.clientId });
}

export function pendingRequestsScreen(requests: readonly CibaPendingRequest[]): ProviderResponse {
  if (requests.length === 0) {
    return htmlResponse(`<!DOCTYPE html>
<html>
<head><title>Sign-in Requests</title></head>
<body>
  <h1>Sign-in Requests</h1>
  <p>No pending sign-in requests.</p>
</body>
</html>`);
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

  return htmlResponse(`<!DOCTYPE html>
<html>
<head><title>Sign-in Requests</title></head>
<body>
  <h1>Sign-in Requests</h1>
  <p>Only approve a request you started yourself on another device.</p>
${requestListHtml}
</body>
</html>`);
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
