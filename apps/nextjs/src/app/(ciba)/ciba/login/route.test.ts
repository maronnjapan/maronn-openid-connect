import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { createCibaLoginTransaction } from '@maronn-openid-connect/experimental/ciba';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { pendingCibaRecord } from '../../../../test-support/fixtures';
import { buildSessionCookie, SESSION_COOKIE_NAME } from '../../../_oidc-provider/cookies';
import { createDatabase, registerUser } from '../../../_oidc-provider/db';
import { buildClearedCibaLoginBindingCookie } from '../../../_oidc-provider/features/ciba/cookies';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from '../../../_oidc-provider/features/ciba/store';
import { stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// The CIBA feature keeps its requests and login transactions in the stores of
// _oidc-provider/features/ciba/store.ts, and provider.ts its users and
// sessions in the key-value store of db/ (in memory for the tests,
// vitest.config.ts), all for the whole file: every test starts a login
// transaction of its own, and only one test signs the user in.

const USER = 'ciba-login-user';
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
 * Start a login transaction as GET /ciba does (with loginAttempts failures
 * behind it), and return it with the Cookie header that carries its binding.
 */
async function loginTransaction(loginAttempts = 0) {
  const { record: transaction, bindingSecret } = await createCibaLoginTransaction(cibaLoginTransactionStore);
  transaction.loginAttempts = loginAttempts;
  return { transaction, binding: `oidc_ciba_login_${transaction.id}=${bindingSecret}` };
}

/** The submission of the sign-in form with fields, from a browser that sends cookie. */
function signIn(cookie: string, fields: { transactionId: string; csrfToken: string; password?: string }): Request {
  return requestTo('/ciba/login', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      login_transaction_id: fields.transactionId,
      csrf_token: fields.csrfToken,
      username: USER,
      password: fields.password ?? PASSWORD,
    }),
  });
}

describe('POST', () => {
  // A forged sign-in cannot carry the binding cookie (login CSRF).
  describe('Binding and CSRF', () => {
    it('should answer the error page with 403 and count no attempt when the binding cookie is missing', async () => {
      const { transaction } = await loginTransaction();

      const response = await POST(signIn('unrelated=1', { transactionId: transaction.id, csrfToken: transaction.csrfToken }));

      expect(response.status).toBe(403);
      expect(await response.text()).toContain('<p>The sign-in request could not be verified</p>');
      expect(transaction.loginAttempts).toBe(0);
    });

    it('should answer the error page with 403 when the csrf_token does not match the transaction', async () => {
      const { transaction, binding } = await loginTransaction();

      const response = await POST(signIn(binding, { transactionId: transaction.id, csrfToken: 'forged-token' }));

      expect(response.status).toBe(403);
      expect(await response.text()).toContain('<p>The sign-in request could not be verified</p>');
    });
  });

  describe('Credentials', () => {
    it('should answer the sign-in form with the attempts left and no cookie after a wrong password', async () => {
      const { transaction, binding } = await loginTransaction();

      const response = await POST(
        signIn(binding, { transactionId: transaction.id, csrfToken: transaction.csrfToken, password: 'wrong' }),
      );
      const html = await response.text();

      expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 200, setCookies: [] });
      expect(html).toContain('<p style="color: red;">Invalid credentials. Attempts remaining: 4</p>');
      expect(html).toContain(`<input type="hidden" name="login_transaction_id" value="${transaction.id}" />`);
      expect(transaction.loginAttempts).toBe(1);
    });

    // maxLoginAttempts is 5 (config.ts): the fifth failure discards the transaction.
    it('should discard the transaction and answer the error page with 429 when the last allowed attempt fails', async () => {
      const { transaction, binding } = await loginTransaction(4);

      const response = await POST(
        signIn(binding, { transactionId: transaction.id, csrfToken: transaction.csrfToken, password: 'wrong' }),
      );

      expect(response.status).toBe(429);
      expect(await response.text()).toContain('<p>Too many login attempts</p>');
      expect(await cibaLoginTransactionStore.findById(transaction.id)).toBeNull();
    });

    it("should open an OP session under a new id, consume the transaction and list the user's requests", async () => {
      const { transaction, binding } = await loginTransaction();
      const record = pendingCibaRecord({ subject: USER });
      await cibaAuthenticationRequestStore.save(record);

      const response = await POST(signIn(binding, { transactionId: transaction.id, csrfToken: transaction.csrfToken }));
      const [sessionCookie = ''] = response.headers.getSetCookie();
      const sessionId = new RegExp(`^${SESSION_COOKIE_NAME}=([^;]+);`).exec(sessionCookie)?.[1] ?? '';

      expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({
        status: 200,
        setCookies: [buildSessionCookie(sessionId), buildClearedCibaLoginBindingCookie(transaction.id)],
      });
      expect(await response.text()).toContain(`<input type="hidden" name="auth_req_id" value="${record.authReqId}" />`);
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: USER });
      expect(await cibaLoginTransactionStore.findById(transaction.id)).toBeNull();
    });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or counting an attempt when the signing keys cannot be loaded', async () => {
    const { transaction, binding } = await loginTransaction();
    const request = signIn(binding, { transactionId: transaction.id, csrfToken: transaction.csrfToken, password: 'wrong' });
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(await cibaLoginTransactionStore.findById(transaction.id)).toMatchObject({ loginAttempts: 0 });
  });
});
