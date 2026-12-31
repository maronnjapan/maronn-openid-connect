import type { AuthTransaction } from '../../../core/index.js';
import { type AuthorizationOutcome, buildErrorResponse } from '../outcome.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-prompt-combination',
  endpoint: 'authorize',
  kind: 'validate',
  label: 'ほかの値と併用された prompt=none を拒否する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'rejectCombinedPromptNone',
  consumes: ['transactionId', 'transaction', 'issuer', 'responseMode'],
  optional: ['responseMode'],
  produces: [],
  removable: false,
  before: ['authenticate-silently', 'reuse-session'],
});

export async function rejectCombinedPromptNone(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
  issuer: string,
  responseMode: AuthorizationResponseMode | undefined,
): Promise<AuthorizationOutcome | undefined> {
  // [^authorize.validate-prompt-combination.1]
  const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!(promptValues.includes('none') && promptValues.length > 1)) return undefined;
  const transactionStore = deps.transactionStore;
  await transactionStore.delete('auth_txn:' + transactionId);
  return {
    kind: 'authorization_response',
    response: await buildErrorResponse(responseMode, transaction.redirectUri, 'invalid_request', transaction.state, 'prompt=none must not be combined with other prompt values', issuer),
  };
}
