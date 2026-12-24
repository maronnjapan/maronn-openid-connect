import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { DeviceOutcome } from './outcome';
import type { ProviderResponse } from '../../../../http';
import { errorPage, escapeHtml, htmlResponse } from '../../../../pages/html';

export function respond(outcome: DeviceOutcome): ProviderResponse {
  if (outcome.kind === 'code_entry') return verificationScreen(outcome.userCode);
  if (outcome.kind === 'invalid_user_code') return invalidUserCodeScreen(outcome.userCode);
  if (outcome.kind === 'error') return errorPage(outcome.error, outcome.statusCode);
  if (outcome.kind === 'session_required') {
    return errorPage('Sign in again to approve this device', 401);
  }
  if (outcome.kind === 'locked_out') {
    // [^nextjs.device-authorization-grant.device.screens.1]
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

export function loginScreen(
  params: { userCode: string; csrfToken: string; error?: string; remainingAttempts?: number },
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

export function approvalScreen(
  params: { userCode: string; csrfToken: string; clientId: string; scopes: readonly string[] },
  cookies: readonly string[] = [],
): ProviderResponse {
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
