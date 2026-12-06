import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import {
  generateUniqueUserCode,
  INVALID_USER_CODE_MESSAGE,
  issueVerificationBinding,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { pendingDeviceRecord } from '../../../../test-support/fixtures';
import { buildSessionCookie, SESSION_COOKIE_NAME } from '../../../_oidc-provider/cookies';
import { createDatabase, registerUser } from '../../../_oidc-provider/db';
import { deviceAuthorizationStore } from '../../../_oidc-provider/features/device-authorization-grant/store';
import { stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// The device-authorization-grant feature keeps its records in one
// deviceAuthorizationStore, and provider.ts its users and sessions in the
// key-value store of db/ (in memory for the tests, vitest.config.ts), both for
// the whole file: every test saves a record with a user_code of its own.

const USER = 'device-login-user';
const PASSWORD = 'correct-password';

beforeAll(async () => {
  await registerUser(createDatabase(), { sub: USER, password: PASSWORD });
});

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Save a pending record with a user_code no other test uses (with loginAttempts
 * failures behind it) and bind it to a browser, as POST /device does: return
 * the record, its csrf_token and the Cookie header that carries the binding.
 */
async function boundRecord(loginAttempts = 0) {
  const record = pendingDeviceRecord({ ...(await generateUniqueUserCode(deviceAuthorizationStore)), loginAttempts });
  await deviceAuthorizationStore.save(record);
  const { bindingSecret, csrfToken } = await issueVerificationBinding(record, deviceAuthorizationStore);
  return { record, csrfToken, binding: `oidc_device_${record.userCode}=${bindingSecret}` };
}

/** The submission of the sign-in form with fields, from a browser that sends cookie (none when null). */
function signIn(cookie: string | null, fields: { userCode: string; csrfToken: string; password?: string }): Request {
  return requestTo('/device/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie === null ? {} : { Cookie: cookie }),
    },
    body: new URLSearchParams({
      user_code: fields.userCode,
      csrf_token: fields.csrfToken,
      username: USER,
      password: fields.password ?? PASSWORD,
    }),
  });
}

describe('POST', () => {
  it('should answer the code entry form with 400 when the code matches no pending record', async () => {
    const { csrfToken, binding } = await boundRecord();

    const response = await POST(signIn(binding, { userCode: 'ZZZZ-ZZZZ', csrfToken }));

    expect(response.status).toBe(400);
    expect(await response.text()).toContain(INVALID_USER_CODE_MESSAGE);
  });

  // RFC 8628 §5.4: the binding cookie is what stops a forged sign-in (login CSRF).
  describe('Binding and CSRF', () => {
    it('should answer the error page with 403 and count no attempt when the binding cookie is missing', async () => {
      const { record, csrfToken } = await boundRecord();

      const response = await POST(signIn('unrelated=1', { userCode: record.userCodeDisplay, csrfToken }));

      expect(response.status).toBe(403);
      expect(await response.text()).toContain('<p>Device verification binding is missing</p>');
      expect(record.loginAttempts).toBe(0);
    });

    it('should answer the error page with 403 when the csrf_token does not match the record', async () => {
      const { record, binding } = await boundRecord();

      const response = await POST(signIn(binding, { userCode: record.userCodeDisplay, csrfToken: 'forged-token' }));

      expect(response.status).toBe(403);
      expect(await response.text()).toContain('<p>CSRF token mismatch</p>');
    });
  });

  describe('Credentials', () => {
    it('should answer the sign-in form with the attempts left and no cookie after a wrong password', async () => {
      const { record, csrfToken, binding } = await boundRecord();

      const response = await POST(signIn(binding, { userCode: record.userCodeDisplay, csrfToken, password: 'wrong' }));

      expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 200, setCookies: [] });
      expect(await response.text()).toContain('<p style="color: red;">Invalid credentials. Attempts remaining: 4</p>');
      expect(record).toMatchObject({ loginAttempts: 1, status: 'pending' });
    });

    // maxLoginAttempts is 5 (config.ts): the fifth failure denies the record.
    it('should deny the record and answer the error page with 429 when the last allowed attempt fails', async () => {
      const { record, csrfToken, binding } = await boundRecord(4);

      const response = await POST(signIn(binding, { userCode: record.userCodeDisplay, csrfToken, password: 'wrong' }));

      expect(response.status).toBe(429);
      expect(await response.text()).toContain('<p>Too many login attempts</p>');
      expect(record).toMatchObject({ loginAttempts: 5, status: 'denied' });
    });

    it('should open an OP session for the user and answer the approval screen with its cookie', async () => {
      const { record, csrfToken, binding } = await boundRecord();

      const response = await POST(signIn(binding, { userCode: record.userCodeDisplay, csrfToken }));
      const [sessionCookie = ''] = response.headers.getSetCookie();
      const sessionId = new RegExp(`^${SESSION_COOKIE_NAME}=([^;]+);`).exec(sessionCookie)?.[1] ?? '';

      expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({
        status: 200,
        setCookies: [buildSessionCookie(sessionId)],
      });
      expect(await response.text()).toContain('<form method="POST" action="/device/approve">');
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: USER });
    });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or counting an attempt when the signing keys cannot be loaded', async () => {
    const { record, csrfToken, binding } = await boundRecord();
    const request = signIn(binding, { userCode: record.userCodeDisplay, csrfToken, password: 'wrong' });
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(record).toMatchObject({ loginAttempts: 0, status: 'pending' });
  });
});
