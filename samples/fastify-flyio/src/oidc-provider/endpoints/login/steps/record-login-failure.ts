import { handleLoginFailure, type AuthTransaction } from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'record-login-failure',
  endpoint: 'login',
  kind: 'persist',
  label: '失敗した試行を数える（ロックアウト）',
  function: 'recordLoginFailure',
  consumes: ['transactionId', 'transaction'],
  produces: [],
  removable: false,
});

export async function recordLoginFailure(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<{ canRetry: boolean; remainingAttempts: number }> {
  const transactionStore = deps.transactionStore;
  const failure = await handleLoginFailure(transactionId, transaction, transactionStore);
  return {
    canRetry: failure.canRetry,
    remainingAttempts: failure.maxAttempts - failure.failedAttempts,
  };
}
