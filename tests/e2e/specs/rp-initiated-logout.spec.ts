import { expect, test } from '../fixtures';

const host = process.env.E2E_HOST ?? '127.0.0.1';
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? '3020');
const clientBaseURL =
  process.env.E2E_CLIENT_BASE_URL ?? `http://${host}:${clientPort}`;
const postLogoutRedirectUri = `${clientBaseURL}/logged-out`;

/**
 * OpenID Connect RP-Initiated Logout 1.0, end-to-end.
 *
 * The OP under test is a CLI-generated sample started with
 * `--enable rp-initiated-logout`, and the E2E client registers its
 * post-logout return page in OIDC_CLIENTS_JSON (postLogoutRedirectUris,
 * playwright.config.ts). Both scenarios verify the session is really gone by
 * starting a fresh authorization and expecting the login screen instead of
 * SSO.
 */
// @feature rp-initiated-logout
test.describe('RP-Initiated Logout (RP-Initiated Logout 1.0)', () => {
  test('should log out through the RP link and return with state, ending SSO', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const response = await request.get(`${issuer}/.well-known/openid-configuration`);
    expect(response.status()).toBe(200);
    const metadata = await response.json() as { end_session_endpoint?: string };
    test.skip(
      metadata.end_session_endpoint === undefined,
      'This sample OP was generated without --enable rp-initiated-logout',
    );
    expect(metadata.end_session_endpoint).toBe(`${issuer}/logout`);

    await page.goto(`${clientBaseURL}/start`);
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(issuer)}/login\\?transaction_id=[^&]+$`));
    await page.getByLabel('Username:').fill('testuser');
    await page.getByLabel('Password:').fill('password');
    await page.getByRole('button', { name: 'Login' }).click();

    // A prior spec (or the first scenario) may have recorded consent for this
    // subject and client, in which case the consent screen is skipped. The
    // consent URL carries no query (the transaction travels in its cookie).
    await page.waitForURL(/\/consent\?transaction_id=|\/callback\?/);
    if (new URL(page.url()).pathname === '/consent') {
      await page.getByRole('button', { name: 'Approve' }).click();
    }
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(clientBaseURL)}/callback\\?`));

    const idToken2 = (await page.getByTestId('token-id-token').textContent())?.trim() ?? '';
    expect(idToken2.split('.')).toHaveLength(3);
    const idToken = await (idToken2);

    // §2: the RP hands the browser to the end_session_endpoint with the ID
    // Token it holds as the hint. Valid hint + matching session: no
    // confirmation screen, immediate logout, §3 redirect with state echoed.
    await page.goto(
      `${issuer}/logout?id_token_hint=${encodeURIComponent(idToken)}` +
        `&post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirectUri)}` +
        '&state=e2e-logout-state',
    );
    await expect(page).toHaveURL(`${postLogoutRedirectUri}?state=e2e-logout-state`);
    await expect(page.getByTestId('logged-out-state')).toHaveText('e2e-logout-state');

    await page.goto(`${clientBaseURL}/start`);
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(issuer)}/login\\?transaction_id=[^&]+$`));
  });

  test('should require an explicit confirmation when no hint is presented', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const response = await request.get(`${issuer}/.well-known/openid-configuration`);
    expect(response.status()).toBe(200);
    const metadata = await response.json() as { end_session_endpoint?: string };
    test.skip(
      metadata.end_session_endpoint === undefined,
      'This sample OP was generated without --enable rp-initiated-logout',
    );
    expect(metadata.end_session_endpoint).toBe(`${issuer}/logout`);

    await page.goto(`${clientBaseURL}/start`);
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(issuer)}/login\\?transaction_id=[^&]+$`));
    await page.getByLabel('Username:').fill('testuser');
    await page.getByLabel('Password:').fill('password');
    await page.getByRole('button', { name: 'Login' }).click();

    // A prior spec (or the first scenario) may have recorded consent for this
    // subject and client, in which case the consent screen is skipped. The
    // consent URL carries no query (the transaction travels in its cookie).
    await page.waitForURL(/\/consent\?transaction_id=|\/callback\?/);
    if (new URL(page.url()).pathname === '/consent') {
      await page.getByRole('button', { name: 'Approve' }).click();
    }
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(clientBaseURL)}/callback\\?`));

    const idToken = (await page.getByTestId('token-id-token').textContent())?.trim() ?? '';
    expect(idToken.split('.')).toHaveLength(3);
    (await (idToken));

    // §2 MUST: without a valid id_token_hint the OP asks first. Nothing is
    // deleted until the user approves the confirmation form.
    await page.goto(`${issuer}/logout`);
    await expect(page).toHaveURL(`${issuer}/logout`);
    await expect(page.getByRole('heading', { name: 'Log out' })).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('heading', { name: 'Logged out' })).toBeVisible();

    await page.goto(`${clientBaseURL}/start`);
    await expect(page).toHaveURL(new RegExp(`^${escapeRegExp(issuer)}/login\\?transaction_id=[^&]+$`));
  });

  test('should name the missing id_token_hint above the confirmation and never redirect', async ({
    page,
    request,
    baseURL,
  }) => {
    const issuer = requireBaseUrl(baseURL);
    const response = await request.get(`${issuer}/.well-known/openid-configuration`);
    expect(response.status()).toBe(200);
    const metadata = await response.json() as { end_session_endpoint?: string };
    test.skip(
      metadata.end_session_endpoint === undefined,
      'This sample OP was generated without --enable rp-initiated-logout',
    );

    // §3: without a hint the OP cannot check the URI, so it does not redirect;
    // §4 lets it say why, and §2 still asks the End-User before logging out.
    const logoutUrl = `${issuer}/logout?post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirectUri)}`;
    await page.goto(logoutUrl);
    await expect(page).toHaveURL(logoutUrl);
    await expect(page.getByRole('heading', { name: 'Error' })).toBeVisible();
    await expect(page.getByText('invalid_request')).toBeVisible();
    await expect(page.getByText('id_token_hint is missing')).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('heading', { name: 'Logged out' })).toBeVisible();
    await expect(page).toHaveURL(`${issuer}/logout/approve`);
  });
});

function requireBaseUrl(baseURL: string | undefined): string {
  if (!baseURL) throw new Error('Playwright baseURL is not configured');
  return baseURL.replace(/\/$/, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
