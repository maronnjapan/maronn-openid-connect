import {
  type AuthTransaction,
  type ValidatedAuthorizationRequest,
  createAuthTransaction,
  generateRandomString,
} from '../../../core';
import type { AuthorizationTransaction } from '../outcome';
import type { AuthorizationResponseMode, ResponseModeTransaction } from '../response-mode';
import { confirmationRecordOf } from '../../../token-binding';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'create-transaction',
  endpoint: 'authorize',
  kind: 'persist',
  label: '認可トランザクションを作って保存する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'createAuthorizationTransaction',
  consumes: ['validatedRequest', 'responseMode', 'codeConfirmation'],
  optional: ['responseMode', 'codeConfirmation'],
  produces: ['transactionId', 'transaction', 'transactionTtlSeconds'],
  removable: false,
});

export async function createAuthorizationTransaction(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  validatedRequest: ValidatedAuthorizationRequest,
  responseMode: AuthorizationResponseMode | undefined,
  codeConfirmation?: Readonly<Record<string, string>>,
): Promise<AuthorizationTransaction> {
  const transactionStore = deps.transactionStore;
  const csrfToken = await generateRandomString(32);
  const transaction: AuthTransaction = {
    ...createAuthTransaction(validatedRequest, csrfToken),
    ...confirmationRecordOf({ cnf: codeConfirmation }),
  };
  const transactionId = await generateRandomString(32);

  const transactionTtlSeconds = 10 * 60;
  // [^authorize.create-transaction.1]
  const stored: ResponseModeTransaction = responseMode ? { ...transaction, responseMode: responseMode.name } : transaction;
  await transactionStore.put('auth_txn:' + transactionId, stored, transactionTtlSeconds);
  return { transactionId, transaction, transactionTtlSeconds };
}
