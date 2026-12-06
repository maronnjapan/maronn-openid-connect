import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import {
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../../test-support/screens.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import type { TransactionStorage } from '../../../store.js';
import { loadTransaction, loadTransactionById, type TransactionReferenceInput } from './load-transaction.js';

const NO_TRANSACTION_MESSAGE =
  'No authorization request is in progress in this browser. Start again from the application.';
const INVALID_BINDING = {
  kind: 'error',
  code: 'invalid_transaction_binding',
  error: 'Invalid authorization transaction.',
  statusCode: 400,
};
const NO_TRANSACTION = { kind: 'error', code: 'invalid_transaction_binding', error: NO_TRANSACTION_MESSAGE, statusCode: 400 };

/** What a request to /login?transaction_id=txn-1 carries, with the Cookie header given. */
function reference(cookie: string | null, urlTransactionIds: readonly string[] = [TRANSACTION_ID]): TransactionReferenceInput {
  return { cookie, urlTransactionIds };
}

/** The dependencies of a provider whose store holds the transaction txn-1. */
async function dependenciesWithTransaction() {
  const db = createEmptyDatabase();
  const transaction = await storeTransaction(db);
  const { deps } = await providerDependencies({ db });
  return { deps, transaction };
}

describe('loadTransaction', () => {
  // OIDC Core 1.0 §3.1.2.3: the transaction cookie names the request this browser is in.
  it('should load the transaction the transaction cookie names', async () => {
    const { deps, transaction } = await dependenciesWithTransaction();

    expect(await loadTransaction(deps, reference(`theme=dark; ${transactionCookie()}`))).toEqual({
      transactionId: TRANSACTION_ID,
      transaction,
    });
  });

  // Without the cookie no transaction is bound to this browser: the code is the one of a mismatched reference.
  it('should answer 400 with invalid_transaction_binding when the browser has no transaction cookie', async () => {
    const { deps } = await dependenciesWithTransaction();

    expect(await loadTransaction(deps, reference(null))).toEqual(NO_TRANSACTION);
    expect(await loadTransaction(deps, reference('theme=dark'))).toEqual(NO_TRANSACTION);
  });

  it('should answer 400 when the transaction of the cookie is not stored', async () => {
    const { deps } = await providerDependencies();

    expect(await loadTransaction(deps, reference(transactionCookie('finished-txn'), ['finished-txn']))).toEqual({
      kind: 'error',
      code: 'transaction_not_found',
      error: 'Auth transaction not found. The session may have expired.',
      statusCode: 400,
    });
  });

  it('should answer 400 for a stored transaction whose expiresAt has passed', async () => {
    const db = createEmptyDatabase();
    await storeTransaction(db, sampleTransaction({ expiresAt: Date.now() - 1000 }));
    const { deps } = await providerDependencies({ db });

    expect(await loadTransaction(deps, reference(transactionCookie()))).toEqual({
      kind: 'error',
      code: 'transaction_expired',
      error: 'Auth transaction has expired. Please start the authorization flow again.',
      statusCode: 400,
    });
  });

  // The URL must name the same transaction as the cookie, with exactly one non-empty transaction_id.
  it.each([
    ['no transaction_id', []],
    ['an empty transaction_id', ['']],
    ['the transaction_id of another transaction', ['txn-2']],
    ['the transaction_id twice', [TRANSACTION_ID, TRANSACTION_ID]],
  ])('should answer 400 when the URL has %s', async (_name, urlTransactionIds) => {
    const { deps } = await dependenciesWithTransaction();

    expect(await loadTransaction(deps, reference(transactionCookie(), urlTransactionIds))).toEqual(INVALID_BINDING);
  });

  it('should load the transaction only when every submitted transaction ID names it as well', async () => {
    const { deps, transaction } = await dependenciesWithTransaction();

    expect(await loadTransaction(deps, reference(transactionCookie()), [TRANSACTION_ID])).toEqual({
      transactionId: TRANSACTION_ID,
      transaction,
    });
    expect(await loadTransaction(deps, reference(transactionCookie()), ['txn-2'])).toEqual(INVALID_BINDING);
  });
});

describe('loadTransactionById', () => {
  it('should load the transaction stored under the id', async () => {
    const { deps, transaction } = await dependenciesWithTransaction();

    expect(await loadTransactionById(deps, TRANSACTION_ID)).toEqual({ transaction });
  });

  it('should rethrow a failure of the store that is not a transaction error', async () => {
    const transactionStore = {
      async get() {
        throw new Error('store unavailable');
      },
    } as unknown as TransactionStorage;

    await expect(loadTransactionById({ transactionStore }, TRANSACTION_ID)).rejects.toThrow('store unavailable');
  });
});
