import { INVALID_USER_CODE_MESSAGE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { describe, expect, it } from 'vitest';
import {
  cookieHeaderOf,
  MISSING_LOGIN_METHODS,
  pendingDeviceRecord,
  signInBrowser,
} from '../../../../../test-support/browser-flows.js';
import { formPost, mountRoutes, requestTo } from '../../../../../test-support/context.js';
import { totpLogin } from '../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../app.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { createProviderStores } from '../../../../db/memory/stores.js';
import { registerUser } from '../../../../db/memory/users.js';
import { passwordLogin } from '../../../../endpoints/login/password-login.js';
import { InMemoryDeviceAuthorizationStore } from '../../store.js';
import { deviceApproveRoute, deviceLoginRoute, deviceRoute } from './page.js';

/** The device screens on a database with alice, and a fresh device store holding one pending record. */
async function deviceApp(options: Partial<OidcProviderOptions> = {}) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  const store = new InMemoryDeviceAuthorizationStore();
  const record = pendingDeviceRecord();
  await store.save(record);
  const values = { deviceAuthorizationStore: store };
  const app = mountRoutes([deviceRoute, deviceLoginRoute, deviceApproveRoute], { db, values, options });
  return { app, db, record };
}

/** The hidden csrf_token of a rendered form. */
function csrfTokenOf(html: string): string {
  return /name="csrf_token" value="([^"]*)"/.exec(html)?.[1] ?? '';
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

    it('should answer a matching code with the sign-in form and the binding cookie', async () => {
      const { app } = await deviceApp();

      const response = await app.request(formPost('/device', { user_code: 'BCDF-GHJK' }));

      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<form method="post" action="/device/login">');
      expect(response.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^oidc_device_BCDFGHJK=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=600$/),
      ]);
    });
  });

  describe('POST /device/approve', () => {
    it('should answer 401 with the error page without an OP session', async () => {
      const { app } = await deviceApp();

      const response = await app.request(formPost('/device/approve', { user_code: 'BCDF-GHJK', decision: 'approve' }));

      expect(response.status).toBe(401);
      expect(await response.text()).toContain('<p>Sign in again to approve this device</p>');
    });

    it('should answer 403 with the error page when the OP session holds no binding cookie', async () => {
      const { app, db } = await deviceApp();
      const session = await signInBrowser(createProviderStores(db), 'alice');

      const response = await app.request(
        formPost('/device/approve', { user_code: 'BCDF-GHJK', csrf_token: 'x', decision: 'approve' }, {
          Cookie: session.cookie,
        }),
      );

      expect(response.status).toBe(403);
      expect(await response.text()).toContain('<p>Device verification binding is missing</p>');
    });
  });

  describe('POST /device/login', () => {
    // maxLoginAttempts is 5 (config.ts).
    it('should answer 429 once the last allowed attempt failed', async () => {
      const { app, record } = await deviceApp();
      const entry = await app.request(formPost('/device', { user_code: 'BCDF-GHJK' }));
      const cookie = cookieHeaderOf(entry.headers.getSetCookie());
      const csrfToken = csrfTokenOf(await entry.text());
      record.loginAttempts = 4;

      const response = await app.request(
        formPost('/device/login', { user_code: 'BCDF-GHJK', csrf_token: csrfToken, username: 'alice', password: 'x' }, {
          Cookie: cookie,
        }),
      );

      expect(response.status).toBe(429);
      expect(await response.text()).toContain('<p>Too many login attempts</p>');
      expect(record.status).toBe('denied');
    });
  });

  // RFC 8628 §3.3: code entry, sign-in and approval in one browser.
  it('should walk a browser through code entry, sign-in and approval to the completed screen', async () => {
    const { app, record } = await deviceApp();

    const entry = await app.request(formPost('/device', { user_code: 'bcdf-ghjk' }));
    const bindingCookie = cookieHeaderOf(entry.headers.getSetCookie());
    const login = await app.request(
      formPost('/device/login', {
        user_code: 'BCDF-GHJK',
        csrf_token: csrfTokenOf(await entry.text()),
        username: 'alice',
        password: 'correct-password',
      }, { Cookie: bindingCookie }),
    );
    const sessionCookie = cookieHeaderOf(login.headers.getSetCookie());
    const approval = await app.request(
      formPost('/device/approve', {
        user_code: 'BCDF-GHJK',
        csrf_token: csrfTokenOf(await login.text()),
        decision: 'approve',
      }, { Cookie: `${bindingCookie}; ${sessionCookie}` }),
    );

    expect(approval.status).toBe(200);
    expect(await approval.text()).toContain('<p>You approved <strong>device-client</strong>.</p>');
    expect(approval.headers.getSetCookie()).toEqual([
      'oidc_device_BCDFGHJK=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
    ]);
    expect(record).toMatchObject({ status: 'approved', subject: 'alice' });
  });

  // The screens sign in with a password only, so what the policy asks for besides cannot be done on them.
  describe('With a loginPolicy that asks for a TOTP code', () => {
    const totp = { next: ['totp'] };
    const CREDENTIALS = { username: 'alice', password: 'correct-password' };

    /** The device screens with a policy, and a browser that has entered the user_code. */
    async function enteredCode(loginPolicy: OidcProviderOptions['loginPolicy']) {
      const { app, record } = await deviceApp({ loginMethods: [passwordLogin, totpLogin({})], loginPolicy });
      const enterCode = (cookie = '') =>
        app.request(formPost('/device', { user_code: 'BCDF-GHJK' }, { Cookie: cookie }));
      const entry = await enterCode();
      const cookie = cookieHeaderOf(entry.headers.getSetCookie());
      const login = await app.request(
        formPost('/device/login', { user_code: 'BCDF-GHJK', csrf_token: csrfTokenOf(await entry.text()), ...CREDENTIALS }, {
          Cookie: cookie,
        }),
      );
      return { app, record, enterCode, cookie, login };
    }

    it('should answer the sign-in with 403 and the error page, without a session cookie', async () => {
      const { login, record } = await enteredCode(() => totp);

      expect(login.status).toBe(403);
      expect(await login.text()).toContain(`<p>${MISSING_LOGIN_METHODS.error}</p>`);
      expect(login.headers.getSetCookie()).toEqual([]);
      expect(record.status).toBe('pending');
    });

    it('should answer the approval and the user_code of a browser signed in before with 403 and the error page', async () => {
      let asksForTotp = false;
      const { app, record, enterCode, cookie, login } = await enteredCode(() => (asksForTotp ? totp : { complete: true }));
      const signedIn = `${cookie}; ${cookieHeaderOf(login.headers.getSetCookie())}`;
      const approval = { user_code: 'BCDF-GHJK', csrf_token: csrfTokenOf(await login.text()), decision: 'approve' };

      asksForTotp = true;
      const refused = [await app.request(formPost('/device/approve', approval, { Cookie: signedIn })), await enterCode(signedIn)];

      expect(refused.map(({ status }) => status)).toEqual([403, 403]);
      expect(await Promise.all(refused.map((response) => response.text()))).toEqual(
        refused.map(() => expect.stringContaining(`<p>${MISSING_LOGIN_METHODS.error}</p>`)),
      );
      expect(record.status).toBe('pending');
    });
  });
});
