import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { sampleTransaction, storeTransaction, TRANSACTION_ID } from '../../../../test-support/screens.js';
import { buildClearedTransactionCookie, buildSessionCookie } from '../../../cookies.js';
import { returnToScreen } from './return-to-screen.js';

describe('returnToScreen', () => {
  // A redirect back to a screen of the OP carries no code, so the transaction has nothing left to do.
  it('should send the browser back to the screen with its session and end the transaction', async () => {
    const { deps, db } = await providerDependencies();
    const transaction = { ...sampleTransaction(), returnTo: '/device/approve?user_code=BCDF-GHJK' };
    await storeTransaction(db, transaction);

    expect(await returnToScreen(deps, TRANSACTION_ID, transaction, 'sid-1')).toEqual({
      kind: 'returned',
      location: 'https://op.example.com/device/approve?user_code=BCDF-GHJK',
      cookies: [buildSessionCookie('sid-1'), buildClearedTransactionCookie()],
    });
    expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
  });

  it('should answer nothing and keep the transaction for the login of an authorization request', async () => {
    const { deps, db } = await providerDependencies();
    const transaction = await storeTransaction(db);

    expect(await returnToScreen(deps, TRANSACTION_ID, transaction, 'sid-1')).toBeUndefined();
    expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(true);
  });
});
