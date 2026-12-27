import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieValueOf, PASSWORD_ONLY, SESSION_AUTH_TIME, signInBrowser } from '../test-support/browser-flows.js';
import { providerDependencies } from '../test-support/context.js';
import { totpLogin } from '../test-support/login-methods.js';
import { TRANSACTION_COOKIE_NAME } from './cookies.js';
import { passwordLogin } from './endpoints/login/password-login.js';
import type { LoginPolicy, LoginPolicyInput } from './login-policy.js';
import { requireScreenLogin, type LoginRedirection } from './screen-login.js';

const NOW = Date.UTC(2026, 0, 1);

/** What a screen of the OP asks a login for. */
const SCREEN = {
  clientId: 'device-client',
  scope: ['openid', 'email'],
  acrValues: 'urn:example:mfa',
  returnTo: '/device/approve?user_code=BCDF-GHJK',
};

/** The dependencies of a provider with a password and a TOTP login, and a browser alice is signed in to. */
async function setUp(input: { loginPolicy?: LoginPolicy; loginMethods?: typeof PASSWORD_ONLY } = {}) {
  const { deps, db, stores } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: input.loginPolicy },
  });
  const { cookie } = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, input.loginMethods);
  return { deps, db, stores, cookie };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('requireScreenLogin', () => {
  describe('Without an OP session', () => {
    // The transaction is what binds the login page to this browser (login CSRF).
    it('should start a login transaction for the client of the screen, bound to this browser by its cookie', async () => {
      const { deps, stores } = await setUp();

      const login = (await requireScreenLogin(deps, { cookie: null }, SCREEN)) as LoginRedirection;
      const transaction = await stores.transactionStore.get('auth_txn:' + login.transactionId);

      expect(login).toEqual({
        kind: 'login',
        transactionId: login.transactionId,
        cookies: [`${TRANSACTION_COOKIE_NAME}=${login.transactionId}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`],
      });
      expect(login.transactionId).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(transaction).toEqual({
        clientId: 'device-client',
        scope: 'openid email',
        acrValues: 'urn:example:mfa',
        returnTo: '/device/approve?user_code=BCDF-GHJK',
        redirectUri: 'https://op.example.com/device/approve?user_code=BCDF-GHJK',
        redirectUriExplicit: true,
        responseType: 'none',
        csrfToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        createdAt: NOW,
        expiresAt: NOW + 600_000,
        failedAttempts: 0,
      });
    });

    it('should treat a session cookie whose session is gone as no OP session', async () => {
      const { deps } = await setUp();

      const login = await requireScreenLogin(deps, { cookie: 'session_id=ended-session' }, SCREEN);

      expect(login).toMatchObject({ kind: 'login' });
    });

    it('should start a transaction of its own for every request', async () => {
      const { deps, db } = await setUp();

      const first = (await requireScreenLogin(deps, { cookie: null }, SCREEN)) as LoginRedirection;
      const second = (await requireScreenLogin(deps, { cookie: null }, SCREEN)) as LoginRedirection;

      expect(cookieValueOf(second.cookies[0] ?? '', TRANSACTION_COOKIE_NAME)).not.toBe(first.transactionId);
      expect(db.transactions.size).toBe(2);
    });
  });

  describe('With an OP session', () => {
    it('should answer the session without a loginPolicy', async () => {
      const { deps, db, cookie } = await setUp();

      expect(await requireScreenLogin(deps, { cookie }, SCREEN)).toEqual({
        kind: 'session',
        session: { subject: 'alice', authTime: SESSION_AUTH_TIME },
      });
      expect(db.transactions.size).toBe(0);
    });

    it('should ask the policy with the methods of the session and what the screen asks the login for', async () => {
      const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
      const { deps, db, cookie } = await setUp({ loginPolicy, loginMethods: PASSWORD_ONLY });

      const login = await requireScreenLogin(deps, { cookie }, SCREEN);

      expect(login).toMatchObject({ kind: 'session', session: { subject: 'alice', loginMethods: PASSWORD_ONLY } });
      expect(loginPolicy.mock.calls).toEqual([
        [
          {
            subject: 'alice',
            completed: PASSWORD_ONLY,
            clientId: 'device-client',
            scopes: ['openid', 'email'],
            requestedAcrValues: 'urn:example:mfa',
            request: { cookie },
          },
        ],
      ]);
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.1.2.3: the browser is not asked again for what it already proved.
    it('should start a login for the method the session lacks, with the methods it has', async () => {
      const { deps, stores, cookie } = await setUp({
        loginPolicy: () => ({ next: ['totp'] }),
        loginMethods: PASSWORD_ONLY,
      });

      const login = (await requireScreenLogin(deps, { cookie }, SCREEN)) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
        loginProgress: { subject: 'alice', completed: PASSWORD_ONLY, next: ['totp'] },
      });
    });

    it('should start a login from the first method when the session says nothing of its login methods', async () => {
      const { deps, stores, cookie } = await setUp({ loginPolicy: () => ({ complete: true }) });

      const login = (await requireScreenLogin(deps, { cookie }, SCREEN)) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).not.toHaveProperty('loginProgress');
    });
  });
});
