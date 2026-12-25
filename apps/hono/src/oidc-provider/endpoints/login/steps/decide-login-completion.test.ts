import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { totpLogin } from '../../../../test-support/login-methods.js';
import { TRANSACTION_ID, sampleTransaction, storeTransaction } from '../../../../test-support/screens.js';
import type { LoginPolicy, LoginPolicyInput } from '../../../login-policy.js';
import type { LoginProgress, LoginTransaction } from '../../../login-progress.js';
import { passwordLogin } from '../password-login.js';
import { decideLoginCompletion } from './decide-login-completion.js';

const NOW = 1767225600;
const REQUEST = { cookie: 'session_id=session-1' };
const password = { method: 'password', amr: ['pwd'], time: NOW - 30 };

/** A provider with a password and a TOTP login, and a stored transaction whose login has come this far. */
async function setUp(input: { loginPolicy?: LoginPolicy; loginProgress?: LoginProgress; transaction?: Partial<LoginTransaction> } = {}) {
  const { deps, db } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({ alice: 'secret' })], loginPolicy: input.loginPolicy },
  });
  const progress = input.loginProgress === undefined ? {} : { loginProgress: input.loginProgress };
  const transaction: LoginTransaction = { ...sampleTransaction(input.transaction), ...progress };
  await storeTransaction(db, transaction);
  const stored = () => db.transactions.get('auth_txn:' + TRANSACTION_ID)?.value as LoginTransaction;
  return { deps, transaction, stored };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('decideLoginCompletion', () => {
  it('should complete the login after one method without a loginPolicy, and keep the method in the transaction', async () => {
    const { deps, transaction, stored } = await setUp();

    const login = await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'password', subject: 'alice', amr: ['pwd'] },
      REQUEST,
    );

    const loginMethods = [{ method: 'password', amr: ['pwd'], time: NOW }];
    expect(login).toEqual({ kind: 'complete', loginMethods });
    expect(stored()).toMatchObject({ loginMethods });
    expect(stored()).not.toHaveProperty('loginProgress');
  });

  // OIDC Core 1.0 §3.1.2.1: acr_values is what the client asks for; the policy decides what it takes.
  it('should ask the loginPolicy with the subject, the methods, the request of the client and of the browser', async () => {
    const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
    const { deps, transaction } = await setUp({
      loginPolicy,
      transaction: { scope: 'openid payments', acrValues: 'urn:example:mfa urn:example:pwd' },
    });

    await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'password', subject: 'alice', amr: ['pwd'] },
      REQUEST,
    );

    expect(loginPolicy.mock.calls).toEqual([
      [
        {
          subject: 'alice',
          completed: [{ method: 'password', amr: ['pwd'], time: NOW }],
          clientId: 'client-1',
          scopes: ['openid', 'payments'],
          requestedAcrValues: 'urn:example:mfa urn:example:pwd',
          request: REQUEST,
        },
      ],
    ]);
  });

  it('should keep the login open for the methods the loginPolicy asks for', async () => {
    const { deps, transaction, stored } = await setUp({ loginPolicy: async () => ({ next: ['totp'] }) });

    const login = await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'password', subject: 'alice', amr: ['pwd'] },
      REQUEST,
    );

    expect(login).toEqual({ kind: 'continue', transactionId: TRANSACTION_ID });
    expect(stored().loginProgress).toEqual({
      subject: 'alice',
      completed: [{ method: 'password', amr: ['pwd'], time: NOW }],
      next: ['totp'],
    });
    expect(stored()).not.toHaveProperty('loginMethods');
  });

  it('should complete the login with every method once the loginPolicy is satisfied', async () => {
    const { deps, transaction, stored } = await setUp({
      loginPolicy: ({ completed }) => (completed.length === 2 ? { complete: true } : { next: ['totp'] }),
      loginProgress: { subject: 'alice', completed: [password], next: ['totp'] },
    });

    const login = await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'totp', subject: 'alice', amr: ['otp'] },
      REQUEST,
    );

    const loginMethods = [password, { method: 'totp', amr: ['otp'], time: NOW }];
    expect(login).toEqual({ kind: 'complete', loginMethods });
    expect(stored()).toMatchObject({ loginMethods });
    expect(stored()).not.toHaveProperty('loginProgress');
  });

  // OIDC Core 1.0 §3.1.2.3: the methods together authenticate one End-User.
  it('should refuse a second method that identified another End-User, and leave the login as it was', async () => {
    const loginProgress = { subject: 'alice', completed: [password], next: ['totp'] };
    const { deps, transaction, stored } = await setUp({ loginPolicy: () => ({ complete: true }), loginProgress });

    const login = await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'totp', subject: 'bob', amr: ['otp'] },
      REQUEST,
    );

    expect(login).toEqual({
      kind: 'error',
      error: 'This login method belongs to another account. Start again from the application.',
      statusCode: 403,
    });
    expect(stored().loginProgress).toEqual(loginProgress);
    expect(stored()).not.toHaveProperty('loginMethods');
  });

  it('should go back to the login page for a method the login does not wait for', async () => {
    const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
    const loginProgress = { subject: 'alice', completed: [password], next: ['totp'] };
    const { deps, transaction, stored } = await setUp({ loginPolicy, loginProgress });

    const login = await decideLoginCompletion(
      deps,
      TRANSACTION_ID,
      transaction,
      { method: 'password', subject: 'alice', amr: ['pwd'] },
      REQUEST,
    );

    expect(login).toEqual({ kind: 'continue', transactionId: TRANSACTION_ID });
    expect(loginPolicy).not.toHaveBeenCalled();
    expect(stored().loginProgress).toEqual(loginProgress);
  });
});
