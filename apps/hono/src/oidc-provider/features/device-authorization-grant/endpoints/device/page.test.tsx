import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { describe, expect, it } from 'vitest';
import { formsOn, openBrowser, signIn } from '../../../../../test-support/browser.js';
import { PASSWORD_ONLY, pendingDeviceRecord, signInBrowser } from '../../../../../test-support/browser-flows.js';
import { formPost, mountRoutes, requestTo } from '../../../../../test-support/context.js';
import { totpCode, totpLogin, totpLoginView } from '../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../app.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { createProviderStores } from '../../../../db/memory/stores.js';
import { registerUser } from '../../../../db/memory/users.js';
import { loginRoute } from '../../../../endpoints/login/page.js';
import { passwordLogin } from '../../../../endpoints/login/password-login.js';
import { InMemoryDeviceAuthorizationStore } from '../../store.js';
import { deviceApproveRoute, deviceRoute } from './page.js';

const PASSWORD_FIELDS = { username: 'alice', password: 'correct-password' };
const TOTP_SECRET = 'secret-of-alice';

/** The device screens and the login page on a database with alice, and a fresh device store holding one pending record. */
async function deviceApp(options: Partial<OidcProviderOptions> = {}) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  const store = new InMemoryDeviceAuthorizationStore();
  const record = pendingDeviceRecord();
  await store.save(record);
  const values = { deviceAuthorizationStore: store };
  const app = mountRoutes([deviceRoute, deviceApproveRoute, loginRoute], { db, values, options });
  return { app, db, record };
}

describe('deviceRoute', () => {
  describe('GET /device', () => {
    // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field.
    it('should render the code entry form pre-filled with the user_code of the query', async () => {
      const { app, record } = await deviceApp();

      const response = await app.request(requestTo('/device?user_code=BCDF-GHJK'));

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(await response.text()).toContain('<input type="text" id="user_code" name="user_code" value="BCDF-GHJK" required=""/>');
      expect(record.csrfToken).toBeNull();
    });
  });

  describe('POST /device', () => {
    // RFC 8628 §5.1: one reason-free message for every code that did not match.
    it('should answer an unknown code with 400 and the reason-free message', async () => {
      const { app } = await deviceApp();

      const response = await app.request(formPost('/device', { user_code: 'ZZZZ-ZZZZ' }));

      expect(response.status).toBe(400);
      expect(await response.text()).toContain(INVALID_USER_CODE_MESSAGE);
    });

    it('should redirect a matching code to the approval screen with the binding cookie', async () => {
      const { app } = await deviceApp();

      const response = await app.request(formPost('/device', { user_code: 'BCDF-GHJK' }));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://op.example.com/device/approve?user_code=BCDF-GHJK');
      expect(response.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^oidc_device_BCDFGHJK=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=600$/),
      ]);
    });
  });
});

describe('deviceApproveRoute', () => {
  // RFC 8628 §5.4: without the binding cookie the screen opens for no one, signed in or not.
  it('should answer 403 with the error page to a browser that did not enter the code', async () => {
    const { app, db } = await deviceApp();
    const session = await signInBrowser(createProviderStores(db), 'alice');

    const responses = [
      await app.request(requestTo('/device/approve?user_code=BCDF-GHJK', { headers: { Cookie: session.cookie } })),
      await app.request(
        formPost('/device/approve', { user_code: 'BCDF-GHJK', csrf_token: 'x', decision: 'approve' }, { Cookie: session.cookie }),
      ),
    ];

    expect(responses.map(({ status }) => status)).toEqual([403, 403]);
    expect(await Promise.all(responses.map((response) => response.text()))).toEqual(
      responses.map(() => expect.stringContaining('<p>Device verification binding is missing</p>')),
    );
  });

  it('should redirect a browser without an OP session to the login page, with the transaction cookie', async () => {
    const { app } = await deviceApp();
    const entry = await app.request(formPost('/device', { user_code: 'BCDF-GHJK' }));
    const bindingCookie = entry.headers.getSetCookie()[0]?.split(';')[0] ?? '';

    const response = await app.request(
      requestTo('/device/approve?user_code=BCDF-GHJK', { headers: { Cookie: bindingCookie } }),
    );
    const location = new URL(response.headers.get('Location') ?? '');

    expect(response.status).toBe(302);
    expect(location.origin + location.pathname).toBe('https://op.example.com/login');
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringContaining(`oidc_txn=${location.searchParams.get('transaction_id')}; `),
    ]);
  });

  // RFC 8628 §3.3: code entry, login and approval in one browser.
  it('should walk a browser through code entry, login and approval to the completed screen', async () => {
    const { app, record } = await deviceApp();
    const browser = openBrowser(app);

    const login = await browser.submit(await browser.open('/device'), 'user_code', { user_code: 'bcdf-ghjk' });
    const approval = await signIn(browser, login, 'password', PASSWORD_FIELDS);
    const completed = await browser.submit(approval, 'csrf_token', { decision: 'approve' });

    expect([login, approval, completed].map(({ path }) => path)).toEqual(['/login', '/device/approve', '/device/approve']);
    expect(login.html).toContain('device-client');
    expect(approval.html).toContain('Confirm that your device is showing this code: <strong>BCDF-GHJK</strong>');
    expect(completed.html).toContain('<p>You approved <strong>device-client</strong>.</p>');
    expect(record).toMatchObject({ status: 'approved', subject: 'alice', amr: ['pwd'] });
    // The binding of the record and the login transaction are used up, and the browser stays signed in.
    expect([...browser.cookies.keys()]).toEqual(['session_id']);
  });

  it('should show the approval screen without a login to a browser with an OP session', async () => {
    const { app, db } = await deviceApp();
    const session = await signInBrowser(createProviderStores(db), 'alice');
    const browser = openBrowser(app, session.cookie);

    const approval = await browser.submit(await browser.open('/device'), 'user_code', { user_code: 'BCDF-GHJK' });

    expect([approval.path, approval.status]).toEqual(['/device/approve', 200]);
    expect(approval.html).toContain('Client <strong>device-client</strong>');
  });

  // The attempts belong to the login, so the code stays valid for another one.
  it('should answer 429 on the login page at the fifth wrong password and keep the device code pending', async () => {
    const { app, record } = await deviceApp();
    const browser = openBrowser(app);

    let page = await browser.submit(await browser.open('/device'), 'user_code', { user_code: 'BCDF-GHJK' });
    for (let attempt = 1; attempt <= 5; attempt++) {
      page = await signIn(browser, page, 'password', { ...PASSWORD_FIELDS, password: 'wrong-password' });
    }

    expect([page.path, page.status]).toEqual(['/login', 429]);
    expect(page.html).toContain('<p>Too many login attempts</p>');
    expect(record.status).toBe('pending');
  });

  describe('With a loginPolicy that asks for a TOTP code', () => {
    /** A password and a TOTP code for every login. */
    const passwordAndTotp = (): Partial<OidcProviderOptions> => ({
      loginMethods: [passwordLogin, totpLogin({ alice: TOTP_SECRET })],
      loginMethodViews: [totpLoginView],
      loginPolicy: ({ completed }) =>
        completed.some(({ method }) => method === 'totp') ? { complete: true } : { next: ['totp'] },
    });

    it('should ask for the password and the TOTP code before it shows the approval screen', async () => {
      const { app, record } = await deviceApp(passwordAndTotp());
      const browser = openBrowser(app);

      const first = await browser.submit(await browser.open('/device'), 'user_code', { user_code: 'BCDF-GHJK' });
      const second = await signIn(browser, first, 'password', PASSWORD_FIELDS);
      const approval = await signIn(browser, second, 'totp', { code: totpCode(TOTP_SECRET) });
      const completed = await browser.submit(approval, 'csrf_token', { decision: 'approve' });

      expect([first, second, approval].map(({ path }) => path)).toEqual(['/login', '/login', '/device/approve']);
      expect([formsOn(first), formsOn(second)]).toEqual([['password'], ['totp']]);
      expect(completed.html).toContain('<p>You approved <strong>device-client</strong>.</p>');
      expect(record).toMatchObject({ status: 'approved', subject: 'alice', amr: ['pwd', 'otp'] });
    });

    // OIDC Core 1.0 §3.1.2.3: the browser is not asked again for what it already proved.
    it('should ask a browser signed in with a password only for the TOTP code', async () => {
      const { app, db } = await deviceApp(passwordAndTotp());
      const session = await signInBrowser(createProviderStores(db), 'alice', undefined, PASSWORD_ONLY);
      const browser = openBrowser(app, session.cookie);

      const login = await browser.submit(await browser.open('/device'), 'user_code', { user_code: 'BCDF-GHJK' });
      const approval = await signIn(browser, login, 'totp', { code: totpCode(TOTP_SECRET) });

      expect([login.path, formsOn(login)]).toEqual(['/login', ['totp']]);
      expect([approval.path, approval.status]).toEqual(['/device/approve', 200]);
    });
  });
});
