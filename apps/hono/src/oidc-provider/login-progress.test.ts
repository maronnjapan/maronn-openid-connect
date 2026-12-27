import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleTransaction, TRANSACTION_ID } from '../test-support/screens.js';
import {
  completedLoginMethodsOf,
  loginChallengeOf,
  loginProgressOf,
  saveCompletedLogin,
  saveLoginProgress,
  type LoginProgress,
  type LoginTransaction,
} from './login-progress.js';
import type { TransactionStorage } from './store.js';

const NOW = 1767225600;
const PASSWORD = { method: 'password', amr: ['pwd'], time: NOW };
const PROGRESS: LoginProgress = { subject: 'alice', completed: [PASSWORD], next: ['totp'] };

/** A store that records what it is asked to keep. */
function recordingStore() {
  return { put: vi.fn(async (..._args: Parameters<TransactionStorage['put']>) => undefined) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('loginProgressOf', () => {
  it('should return the progress of the transaction', () => {
    expect(loginProgressOf({ ...sampleTransaction(), loginProgress: PROGRESS } as LoginTransaction)).toBe(PROGRESS);
  });

  it('should return a login without a completed method for a transaction that has none', () => {
    expect(loginProgressOf(sampleTransaction())).toEqual({ completed: [] });
  });
});

describe('completedLoginMethodsOf', () => {
  it('should return the methods of the completed login only', () => {
    const inProgress: LoginTransaction = { ...sampleTransaction(), loginProgress: PROGRESS };
    const completed: LoginTransaction = { ...sampleTransaction(), loginMethods: [PASSWORD] };

    expect(completedLoginMethodsOf(inProgress)).toBeUndefined();
    expect(completedLoginMethodsOf(completed)).toEqual([PASSWORD]);
  });
});

describe('saveLoginProgress', () => {
  // The transaction keeps the expiry it had: a login method does not extend it.
  it('should store the progress for the time the transaction has left', async () => {
    const store = recordingStore();
    const transaction = sampleTransaction({ expiresAt: (NOW + 90) * 1000 });

    await saveLoginProgress(store, TRANSACTION_ID, transaction, PROGRESS);

    expect(store.put.mock.calls).toEqual([
      ['auth_txn:txn-1', { ...sampleTransaction({ expiresAt: (NOW + 90) * 1000 }), loginProgress: PROGRESS }, 90],
    ]);
  });
});

describe('saveCompletedLogin', () => {
  it('should store the methods of the login in place of its progress', async () => {
    const store = recordingStore();
    const transaction: LoginTransaction = { ...sampleTransaction(), loginProgress: PROGRESS };

    await saveCompletedLogin(store, TRANSACTION_ID, transaction, [PASSWORD]);

    expect(store.put.mock.calls).toEqual([['auth_txn:txn-1', { ...sampleTransaction(), loginMethods: [PASSWORD] }, 600]]);
    expect(transaction).not.toHaveProperty('loginProgress');
  });
});

describe('loginChallengeOf', () => {
  it('should be the same 32 bytes in base64url for the same method and transaction', async () => {
    const challenge = await loginChallengeOf(sampleTransaction(), 'passkey');

    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await loginChallengeOf(sampleTransaction(), 'passkey')).toBe(challenge);
  });

  // WebAuthn §13.4.3: a challenge a response was checked against is not used again.
  it('should differ by transaction and method, and after a failure, a completed method and the login', async () => {
    const transactions: LoginTransaction[] = [
      sampleTransaction(),
      sampleTransaction({ csrfToken: 'csrf-token-of-another-transaction' }),
      sampleTransaction({ failedAttempts: 1 }),
      { ...sampleTransaction(), loginProgress: { completed: [], states: { passkey: { step: 1 } } } },
      { ...sampleTransaction(), loginProgress: PROGRESS },
      { ...sampleTransaction(), loginMethods: [PASSWORD] },
    ];

    const challenges = await Promise.all(transactions.map((transaction) => loginChallengeOf(transaction, 'passkey')));
    challenges.push(await loginChallengeOf(sampleTransaction(), 'another-method'));

    expect(new Set(challenges).size).toBe(transactions.length + 1);
  });

  it('should not contain the csrf_token it is made from', async () => {
    const { csrfToken } = sampleTransaction();

    expect(await loginChallengeOf(sampleTransaction(), 'passkey')).not.toContain(csrfToken);
  });
});
