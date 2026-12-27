import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../test-support/context.js';
import { sampleTransaction, TRANSACTION_ID } from '../../../test-support/screens.js';
import { registerUser } from '../../db/memory/users.js';
import { loginMethodInputOf } from './login-method.js';
import { authenticateWithPassword, passwordLogin } from './password-login.js';

async function depsWithAlice() {
  const { deps, db } = await providerDependencies();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  return deps;
}

describe('authenticateWithPassword', () => {
  // RFC 8176 §2: pwd is password-based authentication.
  it('should authenticate the End-User with the username and password of the form', async () => {
    const form = { username: 'alice', password: 'correct-password' };

    expect(await authenticateWithPassword(await depsWithAlice(), form)).toEqual({
      kind: 'authenticated',
      subject: 'alice',
      amr: ['pwd'],
    });
  });

  it.each([
    ['a wrong password', { username: 'alice', password: 'wrong-password' }],
    ['a form without a username', { password: 'correct-password' }],
    ['a form without a password', { username: 'alice' }],
  ])('should fail for %s', async (_name, form) => {
    expect(await authenticateWithPassword(await depsWithAlice(), form)).toEqual({ kind: 'failed' });
  });
});

describe('passwordLogin', () => {
  it('should be the password method, which verifies the form with authenticateWithPassword()', async () => {
    const deps = await depsWithAlice();
    const input = await loginMethodInputOf(passwordLogin, TRANSACTION_ID, sampleTransaction(), { cookie: null });

    expect(passwordLogin.id).toBe('password');
    expect(await passwordLogin.describe(deps, input)).toEqual({});
    expect(
      await passwordLogin.authenticate?.(deps, { ...input, form: { username: 'alice', password: 'correct-password' } }),
    ).toEqual({ kind: 'authenticated', subject: 'alice', amr: ['pwd'] });
  });
});
