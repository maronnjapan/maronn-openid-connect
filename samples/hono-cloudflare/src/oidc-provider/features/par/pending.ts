import type { AuthTransaction } from '../../core/index.js';
import type { PushedAuthorizationRequestStore } from './store-contract.js';
import type { TransactionStorage } from '../../store.js';

type PendingTransaction = AuthTransaction & { pushedRequestUri?: string };

export function pendingRequestContext(store: PushedAuthorizationRequestStore, transactions: TransactionStorage) {
  let reference: string | undefined;
  const parStore: PushedAuthorizationRequestStore = {
    save: record => store.save(record),
    consume: uri => store.consume(uri),
    async read(uri) {
      if (!store.read) throw new Error('The PAR store does not support pending requests');
      const record = await store.read(uri);
      reference = record?.requestUri;
      return record;
    },
  };
  const transactionStore: TransactionStorage = {
    get: key => transactions.get(key),
    async put(key, value, lifetime) {
      const pending: PendingTransaction = reference ? { ...value, pushedRequestUri: reference } : value;
      await transactions.put(key, pending, lifetime);
    },
    async delete(key) {
      const transaction: PendingTransaction | null = await transactions.get(key);
      if (!transaction) throw new Error('The authorization transaction has ended');
      const uri = transaction.pushedRequestUri;
      if (uri) {
        const record = await store.consume(uri);
        if (!record || record.clientId !== transaction.clientId) throw new Error('The pushed request has ended');
      }
      await transactions.delete(key);
    },
    ...(transactions.recordTokenIssued ? { recordTokenIssued: transactions.recordTokenIssued.bind(transactions) } : {}),
  };
  return { parStore, transactionStore };
}
