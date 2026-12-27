import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { emailCodeLogin, totpCode, totpLogin } from '../../../../test-support/login-methods.js';
import { TRANSACTION_ID, sampleTransaction, storeTransaction } from '../../../../test-support/screens.js';
import { registerUser } from '../../../db/memory/users.js';
import type { LoginProgress, LoginTransaction } from '../../../login-progress.js';
import type { LoginMethod, LoginMethodResult } from '../login-method.js';
import { passwordLogin } from '../password-login.js';
import type { LoginSubmission } from '../screen.js';
import { authenticateEndUser } from './authenticate-user.js';

const NOW = 1767225600;
const CONTINUE = { kind: 'continue', transactionId: TRANSACTION_ID };

/** The login form of a method, submitted from the browser of the transaction. */
function submissionOf(
  form: LoginSubmission['form'],
  loginMethod = '',
): Pick<LoginSubmission, 'loginMethod' | 'form' | 'request'> {
  return { loginMethod, form, request: { cookie: null } };
}

/** A provider with alice, the login methods and a stored transaction, whose login has come this far. */
async function setUp(input: { loginMethods?: LoginMethod[]; loginProgress?: LoginProgress } = {}) {
  const { deps, db } = await providerDependencies({ options: { loginMethods: input.loginMethods } });
  await registerUser(db, { sub: 'alice', email: 'alice@example.com', password: 'correct-password' });
  const progress = input.loginProgress === undefined ? {} : { loginProgress: input.loginProgress };
  const transaction: LoginTransaction = { ...sampleTransaction(), ...progress };
  await storeTransaction(db, transaction);
  return { deps, db, transaction };
}

/** A login method that answers with the result, whatever the form carries. */
function methodAnswering(result: LoginMethodResult): LoginMethod {
  return { id: 'other', describe: async () => ({}), authenticate: vi.fn(async () => result) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('authenticateEndUser', () => {
  describe('Password login', () => {
    // RFC 8176 §2: pwd is password-based authentication.
    it('should return the End-User for the right username and password', async () => {
      const { deps, transaction } = await setUp();

      const user = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        transaction,
        submissionOf({ username: 'alice', password: 'correct-password' }, 'password'),
      );

      expect(user).toEqual({ kind: 'authenticated', method: 'password', subject: 'alice', amr: ['pwd'] });
    });

    it('should take a form that names no login method as the password form', async () => {
      const { deps, transaction } = await setUp();

      const user = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        transaction,
        submissionOf({ username: 'alice', password: 'correct-password' }),
      );

      expect(user).toEqual({ kind: 'authenticated', method: 'password', subject: 'alice', amr: ['pwd'] });
    });

    it.each([
      ['a wrong password', { username: 'alice', password: 'wrong-password' }],
      ['an unknown username', { username: 'mallory', password: 'correct-password' }],
      ['a form without the fields', {}],
    ])('should answer failed for %s', async (_name, form) => {
      const { deps, transaction } = await setUp();

      expect(await authenticateEndUser(deps, TRANSACTION_ID, transaction, submissionOf(form))).toEqual({ kind: 'failed' });
    });
  });

  describe('Other login methods', () => {
    it('should authenticate with the method the form names, for the End-User the login has identified', async () => {
      const secret = 'secret-of-alice';
      const { deps, transaction } = await setUp({
        loginMethods: [passwordLogin, totpLogin({ alice: secret })],
        loginProgress: { subject: 'alice', completed: [{ method: 'password', amr: ['pwd'], time: NOW }], next: ['totp'] },
      });

      const user = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        transaction,
        submissionOf({ code: totpCode(secret) }, 'totp'),
      );

      expect(user).toEqual({ kind: 'authenticated', method: 'totp', subject: 'alice', amr: ['otp'] });
    });

    it('should hand the method the form, the challenge, its state and what the request carries', async () => {
      const method = methodAnswering({ kind: 'failed' });
      const { deps, transaction } = await setUp({
        loginMethods: [method],
        loginProgress: { completed: [], states: { other: { step: 1 }, another: { step: 2 } } },
      });

      await authenticateEndUser(deps, TRANSACTION_ID, transaction, submissionOf({ answer: '42' }, 'other'));

      expect(vi.mocked(method.authenticate!).mock.calls).toEqual([
        [
          deps,
          {
            transactionId: TRANSACTION_ID,
            transaction,
            subject: undefined,
            challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
            state: { step: 1 },
            request: { cookie: null },
            form: { answer: '42' },
          },
        ],
      ]);
    });

    it('should report no amr value for a method that names none', async () => {
      const { deps, transaction } = await setUp({
        loginMethods: [methodAnswering({ kind: 'authenticated', subject: 'alice' })],
      });

      expect(await authenticateEndUser(deps, TRANSACTION_ID, transaction, submissionOf({}, 'other'))).toEqual({
        kind: 'authenticated',
        method: 'other',
        subject: 'alice',
        amr: [],
      });
    });
  });

  describe('A method that needs another submission', () => {
    it('should store the state of the method in the transaction and go back to the login page', async () => {
      const sent: Array<{ email: string; code: string }> = [];
      const { deps, db, transaction } = await setUp({
        loginMethods: [emailCodeLogin({ 'alice@example.com': 'alice' }, sent)],
      });

      const first = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        transaction,
        submissionOf({ email: 'alice@example.com' }, 'email-code'),
      );
      const stored = db.transactions.get('auth_txn:' + TRANSACTION_ID)?.value as LoginTransaction;
      const second = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        stored,
        submissionOf({ code: sent[0]?.code }, 'email-code'),
      );

      expect(first).toEqual(CONTINUE);
      expect(stored.loginProgress).toEqual({
        completed: [],
        states: { 'email-code': { email: 'alice@example.com', codeHash: expect.any(String) } },
      });
      expect(stored.failedAttempts).toBe(0);
      expect(second).toEqual({ kind: 'authenticated', method: 'email-code', subject: 'alice', amr: ['otp'] });
    });
  });

  // The form of a method the login page does not offer now: nothing is checked, and it is no failed attempt.
  describe('A method the login page does not offer', () => {
    const password = { method: 'password', amr: ['pwd'], time: NOW };

    it.each<[string, { loginMethods?: LoginMethod[]; loginProgress?: LoginProgress }, string]>([
      ['a method that is not configured', {}, 'totp'],
      ['a method the login does not wait for', { loginProgress: { subject: 'alice', completed: [password], next: ['totp'] } }, 'password'],
      ['a method that hides itself from the page', { loginMethods: [totpLogin({})] }, 'totp'],
      ['a method with an endpoint of its own', { loginMethods: [{ id: 'elsewhere', describe: async () => ({}) }] }, 'elsewhere'],
      ['the password form of a provider without a password login', { loginMethods: [totpLogin({})] }, ''],
    ])('should go back to the login page for %s', async (_name, options, loginMethod) => {
      const { deps, db, transaction } = await setUp(options);
      const before = structuredClone(db.transactions.get('auth_txn:' + TRANSACTION_ID));

      const outcome = await authenticateEndUser(
        deps,
        TRANSACTION_ID,
        transaction,
        submissionOf({ username: 'alice', password: 'correct-password', code: '000000' }, loginMethod),
      );

      expect(outcome).toEqual(CONTINUE);
      expect(db.transactions.get('auth_txn:' + TRANSACTION_ID)).toEqual(before);
    });
  });
});
