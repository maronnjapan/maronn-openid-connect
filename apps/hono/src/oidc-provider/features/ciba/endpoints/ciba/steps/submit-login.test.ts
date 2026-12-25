import { createCibaLoginTransaction } from '../../../verification.js';
import {
  createInMemoryCibaAuthenticationRequestStore,
  createInMemoryCibaLoginTransactionStore,
} from '../../../request-store.js';
import { describe, expect, it } from 'vitest';
import {
  cookieHeaderOf,
  cookieValueOf,
  MISSING_LOGIN_METHODS,
  pendingCibaRecord,
  requestWith,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../../app.js';
import { buildSessionCookie, SESSION_COOKIE_NAME } from '../../../../../cookies.js';
import { createEmptyDatabase } from '../../../../../db/memory/database.js';
import { registerUser } from '../../../../../db/memory/users.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import { buildCibaLoginBindingCookie, buildClearedCibaLoginBindingCookie } from '../../../cookies.js';
import type { CibaLoginSubmission, CibaOutcome } from '../outcome.js';
import { submitCibaLogin } from './submit-login.js';

/**
 * A login transaction (GET /ciba), the dependencies of POST /ciba/login, and
 * the sign-in form as the browser that received it submits it for alice: the
 * binding cookie, the hidden fields of the transaction and her credentials.
 */
async function loginAttempt(input: { loginAttempts?: number; options?: Partial<OidcProviderOptions> } = {}) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  const transactionStore = createInMemoryCibaLoginTransactionStore();
  const requestStore = createInMemoryCibaAuthenticationRequestStore();
  const { record: transaction, bindingSecret } = await createCibaLoginTransaction(transactionStore);
  transaction.loginAttempts = input.loginAttempts ?? 0;
  const { deps, stores } = await providerDependencies({ db, options: input.options });
  const submission: CibaLoginSubmission = {
    ...requestWith(cookieHeaderOf([buildCibaLoginBindingCookie(transaction.id, bindingSecret, 600)])),
    loginTransactionId: transaction.id,
    csrfToken: transaction.csrfToken,
    username: 'alice',
    password: 'correct-password',
  };
  return {
    deps: { ...deps, cibaLoginTransactionStore: transactionStore, cibaAuthenticationRequestStore: requestStore },
    submission,
    db,
    stores,
    transaction,
    transactionStore,
    requestStore,
  };
}

describe('submitCibaLogin', () => {
  // A forged sign-in cannot carry the binding cookie (login CSRF).
  describe('Binding and CSRF', () => {
    it('should answer a 403 error when the binding cookie is missing', async () => {
      const { deps, submission } = await loginAttempt();

      expect(await submitCibaLogin(deps, { ...submission, cookie: 'unrelated=1' })).toEqual({
        kind: 'error',
        error: 'The sign-in request could not be verified',
        statusCode: 403,
      });
    });

    it('should answer a 403 error when the csrf_token does not match the transaction', async () => {
      const { deps, submission } = await loginAttempt();

      expect(await submitCibaLogin(deps, { ...submission, csrfToken: 'forged-token' })).toEqual({
        kind: 'error',
        error: 'The sign-in request could not be verified',
        statusCode: 403,
      });
    });
  });

  describe('Credentials', () => {
    it('should answer invalid_credentials with 4 attempts left after the first wrong password', async () => {
      const { deps, submission, transaction } = await loginAttempt();

      expect(await submitCibaLogin(deps, { ...submission, password: 'wrong' })).toEqual({
        kind: 'invalid_credentials',
        loginTransactionId: transaction.id,
        csrfToken: transaction.csrfToken,
        remainingAttempts: 4,
      });
    });

    // maxLoginAttempts is 5 (config.ts): the fifth failure discards the transaction.
    it('should discard the transaction and answer locked_out when the last allowed attempt fails', async () => {
      const { deps, submission, transaction, transactionStore } = await loginAttempt({ loginAttempts: 4 });

      expect(await submitCibaLogin(deps, { ...submission, password: 'wrong' })).toEqual({ kind: 'locked_out' });
      expect(await transactionStore.findById(transaction.id)).toBeNull();
    });

    it("should open an OP session under a new id, consume the transaction and list the user's requests", async () => {
      const { deps, submission, stores, transaction, transactionStore, requestStore } = await loginAttempt();
      const record = pendingCibaRecord();
      await requestStore.save(record);

      const outcome = await submitCibaLogin(deps, submission);
      const [sessionCookie = ''] = (outcome as Extract<CibaOutcome, { kind: 'pending_requests' }>).cookies;
      const sessionId = cookieValueOf(sessionCookie, SESSION_COOKIE_NAME) ?? '';

      expect(outcome).toMatchObject({
        kind: 'pending_requests',
        requests: [{ authReqId: record.authReqId, clientId: 'ciba-client', csrfToken: record.csrfToken }],
        cookies: [buildSessionCookie(sessionId), buildClearedCibaLoginBindingCookie(transaction.id)],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
      expect(await transactionStore.findById(transaction.id)).toBeNull();
    });
  });

  // This screen has a password form only, so what the policy asks for besides cannot be completed here.
  describe('Login methods', () => {
    it('should open an OP session with the password as its login method when the policy is satisfied', async () => {
      const { deps, submission, db, requestStore } = await loginAttempt({
        options: { loginPolicy: () => ({ complete: true }) },
      });
      await requestStore.save(pendingCibaRecord());

      expect(await submitCibaLogin(deps, submission)).toMatchObject({ kind: 'pending_requests', requests: [{}] });
      expect([...db.browserSessions.values()]).toMatchObject([
        { subject: 'alice', loginMethods: [{ method: 'password', amr: ['pwd'] }] },
      ]);
    });

    it('should answer the 403 error, open no OP session and end the transaction when no request can be approved', async () => {
      const { deps, submission, db, transaction, transactionStore, requestStore } = await loginAttempt({
        options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: () => ({ next: ['totp'] }) },
      });
      await requestStore.save(pendingCibaRecord());

      expect(await submitCibaLogin(deps, submission)).toEqual(MISSING_LOGIN_METHODS);
      expect(db.browserSessions.size).toBe(0);
      expect(await transactionStore.findById(transaction.id)).toBeNull();
    });

    it('should not check a password when the provider has no password login', async () => {
      const { deps, submission, db } = await loginAttempt({ options: { loginMethods: [totpLogin({})] } });

      expect(await submitCibaLogin(deps, submission)).toEqual(MISSING_LOGIN_METHODS);
      expect(db.browserSessions.size).toBe(0);
    });
  });
});
