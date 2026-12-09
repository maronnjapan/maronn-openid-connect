import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { registerUser } from '../../../db/memory/users.js';
import { authenticateEndUser } from './authenticate-user.js';

async function contextWithAlice() {
  const { deps, db } = await providerDependencies();
  await registerUser(db, { sub: 'alice', email: 'alice@example.com', password: 'correct-password' });
  return deps;
}

describe('authenticateEndUser', () => {
  it('should return the End-User for the right username and password', async () => {
    const deps = await contextWithAlice();

    expect(await authenticateEndUser(deps, 'alice', 'correct-password')).toMatchObject({
      sub: 'alice',
      email: 'alice@example.com',
    });
  });

  it('should return undefined for a wrong password', async () => {
    const deps = await contextWithAlice();

    expect(await authenticateEndUser(deps, 'alice', 'wrong-password')).toBeUndefined();
  });

  it('should return undefined for an unknown username', async () => {
    const deps = await contextWithAlice();

    expect(await authenticateEndUser(deps, 'mallory', 'correct-password')).toBeUndefined();
  });

  it('should return undefined when the user store answers undefined', async () => {
    const { stores } = await providerDependencies();
    const deps = { userStore: { ...stores.userStore, authenticate: async () => undefined } };

    expect(await authenticateEndUser(deps, 'alice', 'correct-password')).toBeUndefined();
  });
});
