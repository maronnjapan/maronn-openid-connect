import { computeAuthTransactionTtlSeconds, sha256, type AuthTransaction } from './core/index.js';
import type { CompletedLoginMethod } from './session.js';
import type { TransactionStorage } from './store.js';

export interface LoginProgress {
  subject?: string;
  completed: readonly CompletedLoginMethod[];
  next?: readonly string[];
  states?: Readonly<Record<string, unknown>>;
}

export interface LoginTransaction extends AuthTransaction {
  loginProgress?: LoginProgress;
  loginMethods?: readonly CompletedLoginMethod[];
  returnTo?: string;
}

export function loginProgressOf(transaction: LoginTransaction): LoginProgress {
  return transaction.loginProgress ?? { completed: [] };
}

export function completedLoginMethodsOf(transaction: LoginTransaction): readonly CompletedLoginMethod[] | undefined {
  return transaction.loginMethods;
}

export async function saveLoginProgress(
  store: Pick<TransactionStorage, 'put'>,
  transactionId: string,
  transaction: LoginTransaction,
  progress: LoginProgress,
): Promise<void> {
  transaction.loginProgress = progress;
  await putTransaction(store, transactionId, transaction);
}

export async function saveCompletedLogin(
  store: Pick<TransactionStorage, 'put'>,
  transactionId: string,
  transaction: LoginTransaction,
  completed: readonly CompletedLoginMethod[],
): Promise<void> {
  delete transaction.loginProgress;
  transaction.loginMethods = completed;
  await putTransaction(store, transactionId, transaction);
}

export function loginChallengeOf(transaction: LoginTransaction, method: string): Promise<string> {
  const { csrfToken, failedAttempts, loginProgress, loginMethods } = transaction;
  return sha256(JSON.stringify([csrfToken, method, failedAttempts, loginProgress, loginMethods]));
}

async function putTransaction(
  store: Pick<TransactionStorage, 'put'>,
  transactionId: string,
  transaction: LoginTransaction,
): Promise<void> {
  const ttlSeconds = computeAuthTransactionTtlSeconds(transaction.expiresAt, Date.now());
  await store.put('auth_txn:' + transactionId, transaction, ttlSeconds);
}
