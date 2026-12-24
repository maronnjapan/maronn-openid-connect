import type { AuthTransaction } from '../../../core/index.js';
import { parseSessionId, type TransactionReference } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'discard-session-for-fresh-login',
  endpoint: 'login',
  kind: 'persist',
  label: 'prompt=login: 既存のセッションを破棄する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'discardSessionForFreshLogin',
  consumes: ['input', 'transactionId', 'transaction'],
  produces: [],
  removable: false,
});

export async function discardSessionForFreshLogin(
  deps: Pick<ProviderDependencies, 'authSessionStore' | 'browserSessionStore'>,
  reference: Pick<TransactionReference, 'cookie'>,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<void> {
  const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!promptValues.includes('login') && !promptValues.includes('select_account')) return;
  const authSessionStore = deps.authSessionStore;
  const browserSessionStore = deps.browserSessionStore;
  await authSessionStore.delete(transactionId);
  const existingSessionId = parseSessionId(reference.cookie);
  if (existingSessionId) await browserSessionStore.delete(existingSessionId);
}
