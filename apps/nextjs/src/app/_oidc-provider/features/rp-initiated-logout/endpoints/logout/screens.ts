import type { LogoutRequestError } from '../../decision';
import type { LogoutOutcome } from './outcome';
import {
  postLogoutRedirectScript,
  scriptRedirectTargetOf,
} from '../../redirect-script';
import type { ProviderResponse } from '../../../../http';
import { errorPage, escapeHtml, htmlResponse } from '../../../../pages/html';
import { redirectWithCookies } from '../../../../pages/respond';

export function respond(outcome: LogoutOutcome): ProviderResponse {
  if (outcome.kind === 'invalid_confirmation') {
    // [^nextjs.rp-initiated-logout.logout.screens.1]
    return errorPage('Invalid logout confirmation', 400);
  }
  if (outcome.kind === 'confirmation') {
    return confirmationScreen(outcome.csrfToken, outcome.cookies, outcome.error);
  }
  if (outcome.kind === 'redirect') {
    if (outcome.frontchannelLogoutUris.length > 0) {
      // [^nextjs.rp-initiated-logout.logout.screens.2]
      return logoutNotificationScreen(
        outcome.frontchannelLogoutUris,
        scriptRedirectTargetOf(outcome.location),
        outcome.cookies,
      );
    }
    // [^nextjs.rp-initiated-logout.logout.screens.3]
    return redirectWithCookies(outcome.location, outcome.cookies);
  }
  if (outcome.frontchannelLogoutUris.length > 0) {
    return logoutNotificationScreen(outcome.frontchannelLogoutUris, undefined, outcome.cookies);
  }
  return completedScreen(outcome.cookies);
}

export function confirmationScreen(
  csrfToken: string,
  cookies: readonly string[],
  error?: LogoutRequestError,
): ProviderResponse {
  const form = `  <form method="POST" action="/logout/approve">
    <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}" />
    <button type="submit">Log out</button>
  </form>
`;
  if (error === undefined) {
    return htmlResponse(
      `<!DOCTYPE html>
<html>
<head><title>Log out</title></head>
<body>
  <h1>Log out</h1>
  <p>Do you want to log out of the OpenID Provider?</p>
  <p>If you did not request this, close this page.</p>
${form}</body>
</html>`,
      { cookies },
    );
  }
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Error</title></head>
<body>
  <h1>Error</h1>
  <p>${escapeHtml(error.error)}</p>
  <p>${escapeHtml(error.errorDescription)}</p>
  <h2>Log out</h2>
  <p>Do you still want to log out of the OpenID Provider?</p>
  <p>If you did not request this, close this page.</p>
${form}</body>
</html>`,
    { cookies },
  );
}

export function completedScreen(cookies: readonly string[]): ProviderResponse {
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

export function logoutNotificationScreen(
  frontchannelLogoutUris: readonly string[],
  redirectTo: string | undefined,
  cookies: readonly string[],
): ProviderResponse {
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
