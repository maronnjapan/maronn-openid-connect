import { describe, expect, it } from 'vitest';
import {
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../../test-support/screens.js';
import type { TransactionReference } from '../../../cookies.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { loadTransaction } from './load-transaction.js';

const INVALID_TRANSACTION = { kind: 'error', error: 'Invalid authorization transaction.', statusCode: 400 };

/** The transaction store of a new in-memory database, as the step reads it. */
function setUp() {
  const db = createEmptyDatabase();
  return { db, deps: { transactionStore: createProviderStores(db).transactionStore } };
}

/** What a request to /consent?transaction_id=txn-1 with the Cookie header carries. */
function reference(cookie: string | null, urlTransactionIds: readonly string[] = ['txn-1']): TransactionReference {
  return { cookie, urlTransactionIds };
}

describe('loadTransaction', () => {
  // OIDC Core 1.0 §3.1.2.4: the transaction cookie names the request this browser is in.
  it('should load the transaction the transaction cookie names', async () => {
    const { db, deps } = setUp();
    const transaction = await storeTransaction(db);

    expect(await loadTransaction(deps, reference(transactionCookie()))).toEqual({
      transactionId: TRANSACTION_ID,
      transaction,
    });
  });

  it('should answer 400 when the browser has no transaction cookie', async () => {
    const { deps } = setUp();

    expect(await loadTransaction(deps, reference('session_id=sid-1'))).toEqual({
      kind: 'error',
      error: 'No authorization request is in progress in this browser. Start again from the application.',
      statusCode: 400,
    });
  });

  it('should answer 400 when the request has no Cookie header', async () => {
    const { deps } = setUp();

    expect(await loadTransaction(deps, reference(null))).toEqual({
      kind: 'error',
      error: 'No authorization request is in progress in this browser. Start again from the application.',
      statusCode: 400,
    });
  });

  it('should answer 400 for a transaction that is finished or expired', async () => {
    const { db, deps } = setUp();
    await storeTransaction(db, sampleTransaction({ expiresAt: Date.now() - 1000 }));

    expect(await loadTransaction(deps, reference(transactionCookie()))).toEqual({
      kind: 'error',
      error: 'Auth transaction has expired. Please start the authorization flow again.',
      statusCode: 400,
    });
  });

  it('should rethrow a failure of the store that is not a transaction error', async () => {
    const { deps } = setUp();
    const transactionStore = {
      ...deps.transactionStore,
      async get(): Promise<never> {
        throw new Error('store unavailable');
      },
    };

    await expect(loadTransaction({ transactionStore }, reference(transactionCookie()))).rejects.toThrow(
      'store unavailable',
    );
  });

  describe('Transaction ID of the URL', () => {
    it.each([
      { name: 'no transaction_id', urlTransactionIds: [] },
      { name: 'an empty transaction_id', urlTransactionIds: [''] },
      { name: 'the transaction_id of another flow', urlTransactionIds: ['another-flow'] },
      { name: 'a repeated transaction_id', urlTransactionIds: ['txn-1', 'txn-1'] },
    ])('should answer 400 for a URL with $name', async ({ urlTransactionIds }) => {
      const { db, deps } = setUp();
      await storeTransaction(db);

      expect(await loadTransaction(deps, reference(transactionCookie(), urlTransactionIds))).toEqual(
        INVALID_TRANSACTION,
      );
    });
  });

  describe('Submitted transaction IDs', () => {
    it('should load the transaction when the submitted ID is the one of the cookie', async () => {
      const { db, deps } = setUp();
      const transaction = await storeTransaction(db);

      expect(await loadTransaction(deps, reference(transactionCookie()), ['txn-1'])).toEqual({
        transactionId: TRANSACTION_ID,
        transaction,
      });
    });

    it.each(['', 'another-flow'])('should answer 400 for a submitted ID (%s) other than the one of the cookie', async (submitted) => {
      const { db, deps } = setUp();
      await storeTransaction(db);

      expect(await loadTransaction(deps, reference(transactionCookie()), [submitted])).toEqual(INVALID_TRANSACTION);
    });
  });
});
