import { createInMemoryCibaAuthenticationRequestStore } from '../../request-store.js';
import { describe, expect, it } from 'vitest';
import { formsOn, openBrowser, signIn } from '../../../../../test-support/browser.js';
import { pendingCibaRecord, signInBrowser } from '../../../../../test-support/browser-flows.js';
import { formPost, mountRoutes, requestTo } from '../../../../../test-support/context.js';
import { totpCode, totpLogin, totpLoginView } from '../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../app.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { createProviderStores } from '../../../../db/memory/stores.js';
import { registerUser } from '../../../../db/memory/users.js';
import { loginRoute } from '../../../../endpoints/login/page.js';
import { passwordLogin } from '../../../../endpoints/login/password-login.js';
import { cibaApproveRoute, cibaRoute } from './page.js';

const PASSWORD_FIELDS = { username: 'alice', password: 'correct-password' };
const TOTP_SECRET = 'secret-of-alice';

/** The CIBA screens and the login page on a database with alice, and a fresh CIBA store holding the record. */
async function cibaApp(options: Partial<OidcProviderOptions> = {}, record = pendingCibaRecord({ bindingMessage: 'W4SCT' })) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  const requestStore = createInMemoryCibaAuthenticationRequestStore();
  await requestStore.save(record);
  const values = { cibaAuthenticationRequestStore: requestStore };
  const app = mountRoutes([cibaRoute, cibaApproveRoute, loginRoute], { db, values, options });
  return { app, db, record };
}

describe('cibaRoute', () => {
  it('should redirect a browser without an OP session to the login page, with the transaction cookie', async () => {
    const { app } = await cibaApp();

    const response = await app.request(requestTo('/ciba'));
    const location = new URL(response.headers.get('Location') ?? '');

    expect(response.status).toBe(302);
    expect(location.origin + location.pathname).toBe('https://op.example.com/login');
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringContaining(`oidc_txn=${location.searchParams.get('transaction_id')}; `),
    ]);
  });

  // CIBA Core 1.0 §7.1: the binding_message is shown for the End-User to compare.
  it("should render the signed-in user's pending requests with their binding_message", async () => {
    const { app, db, record } = await cibaApp();
    const session = await signInBrowser(createProviderStores(db), 'alice');

    const response = await app.request(requestTo('/ciba', { headers: { Cookie: session.cookie } }));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('Confirm that your device is showing this message: <strong>W4SCT</strong>');
    expect(html).toContain(`<input type="hidden" name="auth_req_id" value="${record.authReqId}"/>`);
    expect(html).toContain(`<input type="hidden" name="csrf_token" value="${record.csrfToken}"/>`);
  });
});

describe('cibaApproveRoute', () => {
  it('should answer 400 with the error page for a decision other than approve or deny', async () => {
    const { app, db, record } = await cibaApp();
    const session = await signInBrowser(createProviderStores(db), 'alice');

    const response = await app.request(
      formPost('/ciba/approve', { auth_req_id: record.authReqId, csrf_token: 'x', decision: 'later' }, {
        Cookie: session.cookie,
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('<p>invalid_request</p><p>decision must be approve or deny</p>');
  });

  it('should answer 403 with the error page for a csrf_token the list did not issue', async () => {
    const { app, db, record } = await cibaApp();
    const session = await signInBrowser(createProviderStores(db), 'alice');

    const response = await app.request(
      formPost('/ciba/approve', { auth_req_id: record.authReqId, csrf_token: 'x', decision: 'approve' }, {
        Cookie: session.cookie,
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('<p>The authentication request could not be verified</p>');
  });

  it('should walk a browser through the login and the approval to the completed screen', async () => {
    const { app, record } = await cibaApp();
    const browser = openBrowser(app);

    const login = await browser.open('/ciba');
    const listing = await signIn(browser, login, 'password', PASSWORD_FIELDS);
    const completed = await browser.submit(listing, 'auth_req_id', { decision: 'approve' });

    expect([login, listing, completed].map(({ path }) => path)).toEqual(['/login', '/ciba', '/ciba/approve']);
    expect(completed.html).toContain('<p>You approved <strong>ciba-client</strong>.</p>');
    expect(record).toMatchObject({ status: 'approved', approvedScope: ['openid', 'profile'], amr: ['pwd'] });
    // The login transaction is used up, and the browser stays signed in.
    expect([...browser.cookies.keys()]).toEqual(['session_id']);
  });

  // The policy asks for a TOTP code for the client of the request, so the login goes on when its request is known.
  it('should ask for the TOTP code the client of the request needs before it shows the list', async () => {
    const { app, record } = await cibaApp({
      loginMethods: [passwordLogin, totpLogin({ alice: TOTP_SECRET })],
      loginMethodViews: [totpLoginView],
      loginPolicy: ({ clientId, completed }) =>
        clientId !== 'ciba-client' || completed.some(({ method }) => method === 'totp')
          ? { complete: true }
          : { next: ['totp'] },
    });
    const browser = openBrowser(app);

    const first = await browser.open('/ciba');
    const second = await signIn(browser, first, 'password', PASSWORD_FIELDS);
    const listing = await signIn(browser, second, 'totp', { code: totpCode(TOTP_SECRET) });
    const completed = await browser.submit(listing, 'auth_req_id', { decision: 'approve' });

    expect([first, second, listing].map(({ path }) => path)).toEqual(['/login', '/login', '/ciba']);
    expect([formsOn(first), formsOn(second)]).toEqual([['password'], ['totp']]);
    expect(completed.html).toContain('<p>You approved <strong>ciba-client</strong>.</p>');
    expect(record).toMatchObject({ status: 'approved', amr: ['pwd', 'otp'] });
  });
});
