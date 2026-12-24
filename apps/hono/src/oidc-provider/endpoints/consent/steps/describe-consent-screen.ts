import type { AuthTransaction } from '../../../core/index.js';
import { resolveClientDisplay } from '../../../client-display.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import type { ConsentScreen } from '../screen.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'describe-consent-screen',
  endpoint: 'consent',
  kind: 'transform',
  label: '同意画面の表示内容を組み立てる',
  spec: 'OIDC Dynamic Client Registration 1.0 §2',
  function: 'describeConsentScreen',
  consumes: ['transactionId', 'transaction'],
  produces: ['screen'],
  removable: false,
});

export async function describeConsentScreen(
  deps: Pick<ProviderDependencies, 'authSessionStore' | 'clientResolver' | 'config'>,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<ConsentScreen> {
  // [^consent.describe-consent-screen.1]
  const authSessionStore = deps.authSessionStore;
  const consentSession = await authSessionStore.get(transactionId);
  const requestedScopes = transaction.scope.split(' ').filter(Boolean);
  const displayedScopes = consentSession
    ? await resolveGrantableScopes(requestedScopes, consentSession.subject)
    : requestedScopes;

  return {
    kind: 'screen',
    transactionId,
    csrfToken: transaction.csrfToken,
    scopes: displayedScopes,
    client: await resolveClientDisplay(deps.clientResolver, deps.config, transaction.clientId),
  };
}
