import { expect, test } from '../fixtures';
import type { APIRequestContext, Page } from '@playwright/test';

const host = process.env.E2E_HOST ?? '127.0.0.1';
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? '3020');
const clientBaseURL =
  process.env.E2E_CLIENT_BASE_URL ?? `http://${host}:${clientPort}`;
const resourceServerPort = Number(process.env.E2E_RESOURCE_SERVER_PORT ?? '3030');
const resourceServerURL =
  process.env.E2E_RESOURCE_SERVER_URL ?? `http://${host}:${resourceServerPort}`;
// Registered in playwright.config.ts with the redirect URI <clientBaseURL>/callback
// and the post-logout return page <clientBaseURL>/logged-out.
const clientId = 'e2e-client';
const postLogoutRedirectUri = `${clientBaseURL}/logged-out`;
const BROWSER_STATE_COOKIE = 'oidc_browser_state';

/**
 * EXPERIMENTAL — OpenID Connect Session Management 1.0, end-to-end.
 *
 * The OP under test is generated with `--enable session-management` (and
 * rp-initiated-logout, which it requires). A successful authorization
 * response carries session_state and sets the browser state cookie (§2), and
 * the check_session_iframe the OP advertises (§3.3) answers a page of the
 * client the way an RP's own iframe would ask it (§3.1, §4.1): "unchanged"
 * while the session lasts, "changed" once the end session endpoint ended it,
 * and "error" to a page of another origin. Each test embeds the iframe in a
 * page of the origin it asks from, since the iframe answers the origin of the
 * message only.
 *
 * An OP generated without the feature advertises no check_session_iframe,
 * and every test here skips itself.
 */
// @feature session-management
test.describe('Session Management (Session Management 1.0)', () => {
  test('should put session_state into the authorization response and set the browser state cookie that scripts can read', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const checkSessionIframe = await checkSessionIframeOf(request, issuer);
    test.skip(checkSessionIframe === undefined, 'This sample OP was generated without --enable session-management');
    expect(checkSessionIframe).toBe(`${issuer}/session/check`);

    const callback = await signInThroughClient(page, issuer);

    // §2: session_state = hex(SHA-256(...)) "." salt; the salt is 16 random bytes in base64url.
    expect(callback.searchParams.get('session_state')).toMatch(/^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/);
    // §3.2: the iframe's script reads the cookie, so it is not HttpOnly; it lasts as long as the session cookie.
    const cookie = (await page.context().cookies(issuer)).find((entry) => entry.name === BROWSER_STATE_COOKIE);
    expect(cookie).toMatchObject({ httpOnly: false, secure: true, sameSite: 'None', path: '/', expires: -1 });
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('should answer unchanged from the check_session_iframe while the session lasts, and changed after the logout', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const checkSessionIframe = await checkSessionIframeOf(request, issuer);
    test.skip(checkSessionIframe === undefined, 'This sample OP was generated without --enable session-management');

    const callback = await signInThroughClient(page, issuer);
    const sessionState = callback.searchParams.get('session_state') ?? '';
    const idToken = (await page.getByTestId('token-id-token').textContent())?.trim() ?? '';

    // §3.2: the page of the client, at the origin of its redirect_uri, asks about the session it signed in with.
    expect(await askCheckSessionIframe(page, requireString(checkSessionIframe), `${clientId} ${sessionState}`)).toBe('unchanged');

    // RP-Initiated Logout 1.0 §2: the end session endpoint ends the session and returns to the client.
    await page.goto(
      `${issuer}/logout?id_token_hint=${encodeURIComponent(idToken)}` +
        `&post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirectUri)}`,
    );
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(postLogoutRedirectUri)}`));

    // §3.2: the logout overwrote the browser state, so the session_state of the ended session no longer matches.
    expect(await askCheckSessionIframe(page, requireString(checkSessionIframe), `${clientId} ${sessionState}`)).toBe('changed');
  });

  test('should answer error to a message from an origin that is not one of a redirect_uri of the client', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const checkSessionIframe = await checkSessionIframeOf(request, issuer);
    test.skip(checkSessionIframe === undefined, 'This sample OP was generated without --enable session-management');

    const callback = await signInThroughClient(page, issuer);
    const sessionState = callback.searchParams.get('session_state') ?? '';

    // The resource server is not an origin of a redirect_uri of the client, so the iframe does not compute.
    await page.goto(`${resourceServerURL}/health`);
    expect(await askCheckSessionIframe(page, requireString(checkSessionIframe), `${clientId} ${sessionState}`)).toBe('error');
  });
});

/** The check_session_iframe the OP advertises (Session Management 1.0 §3.3); undefined without the feature. */
async function checkSessionIframeOf(request: APIRequestContext, issuer: string): Promise<string | undefined> {
  const response = await request.get(`${issuer}/.well-known/openid-configuration`);
  return ((await response.json()) as { check_session_iframe?: string }).check_session_iframe;
}

/**
 * Signs testuser in through the E2E client's authorization code flow, approves
 * the consent screen when it shows, and returns the URL of the client's
 * callback (the authorization response).
 */
async function signInThroughClient(page: Page, issuer: string): Promise<URL> {
  await page.goto(`${clientBaseURL}/start`);
  await page.waitForURL(new RegExp(`^${escapeRegExp(issuer)}/login\\?transaction_id=[^&]+$`));
  await page.getByLabel('Username:').fill('testuser');
  await page.getByLabel('Password:').fill('password');
  await page.getByRole('button', { name: 'Login' }).click();
  // Another spec may have recorded consent for this subject and client already.
  await page.waitForURL(/\/consent\?transaction_id=|\/callback\?/);
  if (new URL(page.url()).pathname === '/consent') {
    await page.getByRole('button', { name: 'Approve' }).click();
  }
  await page.waitForURL(new RegExp(`^${escapeRegExp(clientBaseURL)}/callback\\?`));
  return new URL(page.url());
}

/**
 * Embeds the check_session_iframe in the current page, as an RP's page does
 * (Session Management 1.0 §4.1), posts it the message once it has loaded, and
 * returns its answer: "unchanged", "changed" or "error" (§3.2).
 */
async function askCheckSessionIframe(page: Page, checkSessionIframe: string, message: string): Promise<string> {
  return page.evaluate(
    ({ src, text }) =>
      new Promise<string>((resolve, reject) => {
        const frame = document.createElement('iframe');
        frame.style.display = 'none';
        const timer = setTimeout(() => reject(new Error('The check_session_iframe did not answer')), 10_000);
        window.addEventListener('message', function listen(event) {
          if (event.source !== frame.contentWindow) return;
          window.removeEventListener('message', listen);
          clearTimeout(timer);
          resolve(String(event.data));
        });
        frame.addEventListener('load', () => {
          frame.contentWindow?.postMessage(text, new URL(src).origin);
        });
        frame.src = src;
        document.body.appendChild(frame);
      }),
    { src: checkSessionIframe, text: message },
  );
}

function requireString(value: string | undefined): string {
  if (value === undefined) throw new Error('Expected a string');
  return value;
}

function requireBaseUrl(baseURL: string | undefined): string {
  if (!baseURL) throw new Error('Playwright baseURL is not configured');
  return baseURL.replace(/\/$/, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
