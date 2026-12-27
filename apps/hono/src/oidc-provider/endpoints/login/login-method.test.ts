import { describe, expect, it } from 'vitest';
import { sampleTransaction, TRANSACTION_ID } from '../../../test-support/screens.js';
import { loginChallengeOf, type LoginProgress, type LoginTransaction } from '../../login-progress.js';
import { configuredLoginMethods, isLoginMethodOffered, loginMethodInputOf, type LoginMethod } from './login-method.js';

const REQUEST = { cookie: 'session_id=session-1' };
const PASSWORD = { method: 'password', amr: ['pwd'], time: 1767225600 };

function methodWith(id: string): LoginMethod {
  return { id, describe: async () => ({}) };
}

function transactionWith(loginProgress: LoginProgress): LoginTransaction {
  return { ...sampleTransaction(), loginProgress };
}

describe('configuredLoginMethods', () => {
  it('should return the methods in the given order', () => {
    const methods = [methodWith('passkey'), methodWith('password')];

    expect(configuredLoginMethods(methods)).toEqual(methods);
  });

  // The login page, the policy and the state of a method name it by its id.
  it('should reject two methods with the same id', () => {
    expect(() => configuredLoginMethods([methodWith('otp'), methodWith('password'), methodWith('otp')])).toThrow(
      'Two login methods have the id "otp"',
    );
  });
});

describe('isLoginMethodOffered', () => {
  it('should offer every method until the policy asked for one', () => {
    expect(isLoginMethodOffered(sampleTransaction(), 'password')).toBe(true);
    expect(isLoginMethodOffered(transactionWith({ completed: [], states: { totp: {} } }), 'password')).toBe(true);
  });

  it('should offer only the methods the policy asked for', () => {
    const transaction = transactionWith({ subject: 'alice', completed: [PASSWORD], next: ['totp', 'passkey'] });

    expect(isLoginMethodOffered(transaction, 'passkey')).toBe(true);
    expect(isLoginMethodOffered(transaction, 'password')).toBe(false);
  });
});

describe('loginMethodInputOf', () => {
  it('should hand a method the End-User identified so far, its own state and its own challenge', async () => {
    const transaction = transactionWith({
      subject: 'alice',
      completed: [PASSWORD],
      next: ['totp'],
      states: { totp: { step: 1 }, passkey: { step: 2 } },
    });

    expect(await loginMethodInputOf(methodWith('totp'), TRANSACTION_ID, transaction, REQUEST)).toEqual({
      transactionId: TRANSACTION_ID,
      transaction,
      subject: 'alice',
      challenge: await loginChallengeOf(transaction, 'totp'),
      state: { step: 1 },
      request: REQUEST,
    });
  });

  it('should hand over neither an End-User nor a state at the start of a login', async () => {
    const input = await loginMethodInputOf(methodWith('totp'), TRANSACTION_ID, sampleTransaction(), REQUEST);

    expect(input).toMatchObject({ subject: undefined, state: undefined });
  });
});
