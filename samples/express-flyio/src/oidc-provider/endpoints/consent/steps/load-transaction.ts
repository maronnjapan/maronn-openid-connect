import { getAuthTransaction, validateTransactionId, type AuthTransaction } from '../../../core/index.js';
import { parseTransactionId, urlTransactionIdOf, type TransactionReference } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { type ConsentError, transactionErrorOutcome } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'load-transaction',
  endpoint: 'consent',
  kind: 'resolve',
  label: 'Cookie が指すトランザクションを読み込む',
  spec: 'OIDC Core 1.0 §3.1.2.4',
  function: 'loadTransaction',
  consumes: ['input'],
  produces: ['transactionId', 'transaction'],
  removable: false,
});

export async function loadTransaction(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  reference: TransactionReference,
  submittedTransactionIds: readonly unknown[] = [],
): Promise<{ transactionId: string; transaction: AuthTransaction } | ConsentError> {
  const transactionId = parseTransactionId(reference.cookie);
  if (!transactionId) {
    return {
      kind: 'error',
      error: 'No authorization request is in progress in this browser. Start again from the application.',
      statusCode: 400,
    };
  }
  const transactionStore = deps.transactionStore;
  try {
    validateTransactionId(transactionId, [urlTransactionIdOf(reference), ...submittedTransactionIds]);
    return { transactionId, transaction: await getAuthTransaction(transactionId, transactionStore) };
  } catch (error) {
    return transactionErrorOutcome(error);
  }
}
