import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { ProviderConfig } from '../../../../config';
import { buildTransactionPath } from '../../../../core';
import { deviceApprovalPathOf, type DeviceOutcome } from './outcome';
import type { ProviderResponse } from '../../../../http';
import { errorPage, escapeHtml, htmlResponse } from '../../../../pages/html';
import { redirectWithCookies } from '../../../../pages/respond';

export function respond(config: ProviderConfig, outcome: DeviceOutcome): ProviderResponse {
  if (outcome.kind === 'code_entry') return verificationScreen(outcome.userCode);
  if (outcome.kind === 'invalid_user_code') return invalidUserCodeScreen(outcome.userCode);
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'code_accepted') {
    const approvalUrl = new URL(deviceApprovalPathOf(outcome.userCode), config.issuer).toString();
    return redirectWithCookies(approvalUrl, outcome.cookies);
  }
  if (outcome.kind === 'login') {
    const loginUrl = new URL(buildTransactionPath('/login', outcome.transactionId), config.issuer).toString();
    return redirectWithCookies(loginUrl, outcome.cookies);
  }
  if (outcome.kind === 'approval') {
    return approvalScreen({
      userCode: outcome.userCode,
      csrfToken: outcome.csrfToken,
      clientId: outcome.clientId,
      scopes: outcome.scopes,
    });
  }
  return completedScreen({ approved: outcome.approved, clientId: outcome.clientId }, outcome.cookies);
}

export function verificationScreen(userCode: string, error?: string): ProviderResponse {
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

export function invalidUserCodeScreen(userCode: string): ProviderResponse {
  return verificationScreen(userCode, INVALID_USER_CODE_MESSAGE);
}

export function approvalScreen(params: {
  userCode: string;
  csrfToken: string;
  clientId: string;
  scopes: readonly string[];
}): ProviderResponse {
  const scopeListHtml = params.scopes.map((scope) => `    <li>${escapeHtml(scope)}</li>`).join('\n');
  return htmlResponse(`<!DOCTYPE html>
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
</html>`);
}

export function completedScreen(
  params: { approved: boolean; clientId: string },
  cookies: readonly string[] = [],
): ProviderResponse {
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
