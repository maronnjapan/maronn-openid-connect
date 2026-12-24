import { getAuthTransaction, validateTransactionId, type AuthTransaction } from '../../../core/index.js';
import { parseTransactionId, urlTransactionIdOf, type TransactionReference } from '../../../cookies.js';
import { type LoginError, transactionErrorOutcome } from '../screen.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'load-transaction',
  endpoint: 'login',
  kind: 'resolve',
  label: 'Cookie が指すトランザクションを読み込む',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'loadTransaction',
  consumes: ['input'],
  produces: ['transactionId', 'transaction'],
  removable: false,
});

export async function loadTransaction(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  reference: TransactionReference,
  submittedTransactionIds: readonly unknown[] = [],
): Promise<{ transactionId: string; transaction: AuthTransaction } | LoginError> {
  const transactionId = parseTransactionId(reference.cookie);
  if (!transactionId) {
    return {
      kind: 'error',
      error: 'No authorization request is in progress in this browser. Start again from the application.',
      statusCode: 400,
    };
  }
  try {
    validateTransactionId(transactionId, [urlTransactionIdOf(reference), ...submittedTransactionIds]);
  } catch (error) {
    return transactionErrorOutcome(error);
  }
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  return { transactionId, transaction: loaded.transaction };
}

export async function loadTransactionById(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  transactionId: string,
): Promise<{ transaction: AuthTransaction } | LoginError> {
  const transactionStore = deps.transactionStore;
  try {
    return { transaction: await getAuthTransaction(transactionId, transactionStore) };
  } catch (error) {
    return transactionErrorOutcome(error);
  }
}
