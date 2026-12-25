import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { TRANSACTION_ID, sampleTransaction } from '../../../../test-support/screens.js';
import type { LoginTransaction } from '../../../login-progress.js';
import { requireAuthenticatedSubject } from './require-authenticated-subject.js';

describe('requireAuthenticatedSubject', () => {
  it('should return the subject the login step stored for the transaction', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.authSessionStore.set(TRANSACTION_ID, { subject: 'alice', authTime: 1700000000, sessionId: 'sid-1' });

    expect(await requireAuthenticatedSubject(deps, TRANSACTION_ID, sampleTransaction())).toEqual({
      subject: 'alice',
      authTime: 1700000000,
      sessionId: 'sid-1',
    });
  });

  it('should return the login methods the transaction keeps with the subject', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.authSessionStore.set(TRANSACTION_ID, { subject: 'alice', authTime: 1700000000, sessionId: 'sid-1' });
    const loginMethods = [{ method: 'password', amr: ['pwd'], time: 1700000000 }];
    const transaction: LoginTransaction = { ...sampleTransaction(), loginMethods };

    expect(await requireAuthenticatedSubject(deps, TRANSACTION_ID, transaction)).toEqual({
      subject: 'alice',
      authTime: 1700000000,
      sessionId: 'sid-1',
      loginMethods,
    });
  });

  it('should return undefined when the login step was skipped', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.authSessionStore.set('another-transaction', { subject: 'alice', authTime: 1700000000 });

    expect(await requireAuthenticatedSubject(deps, TRANSACTION_ID, sampleTransaction())).toBeUndefined();
  });
});
