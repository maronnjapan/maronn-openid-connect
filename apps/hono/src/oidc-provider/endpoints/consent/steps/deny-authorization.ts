import type { AuthTransaction } from '../../../core/index.js';
import type { ConsentOutcome } from '../screen.js';
import { buildConsentRedirect } from './build-authorization-response.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'deny-authorization',
  endpoint: 'consent',
  kind: 'respond',
  label: '拒否: access_denied で応答する',
  spec: 'OIDC Core 1.0 §3.1.2.6',
  function: 'denyAuthorizationRequest',
  consumes: ['transactionId', 'transaction', 'issuer'],
  produces: ['outcome'],
  removable: false,
});

export async function denyAuthorizationRequest(
  deps: ProviderDependencies,
  transactionId: string,
  transaction: AuthTransaction,
  issuer: string,
): Promise<ConsentOutcome> {
  const transactionStore = deps.transactionStore;
  const authSessionStore = deps.authSessionStore;
  await transactionStore.delete('auth_txn:' + transactionId);
  await authSessionStore.delete(transactionId);
  // [^consent.deny-authorization.1]
  return buildConsentRedirect(deps, transaction, transaction.redirectUri, {
    error: 'access_denied',
    state: transaction.state,
  }, issuer);
}
