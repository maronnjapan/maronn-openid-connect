import type { AuthTransaction, AuthorizationCodeData } from '../../../core/index.js';
import type { AuthSessionInfo } from '../../../store.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { recordLoggedInClient } from '../../../logged-in-clients.js';

export const meta = step({
  id: 'record-consent',
  endpoint: 'consent',
  kind: 'persist',
  label: '同意とグラントを記録する',
  spec: 'OIDC Core 1.0 §3.1.2.4',
  function: 'recordConsentDecision',
  calls: ['consentResolver.recordConsent', 'consentResolver.recordGrant'],
  consumes: ['transactionId', 'transaction', 'session', 'authCodeData', 'grantedScope'],
  produces: [],
  removable: false,
});

export async function recordConsentDecision(
  deps: Pick<ProviderDependencies, 'authSessionStore' | 'consentResolver' | 'browserSessionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
  session: AuthSessionInfo,
  grant: Pick<AuthorizationCodeData, 'grantId'>,
  grantedScope: string[],
): Promise<void> {
  const authSessionStore = deps.authSessionStore;
  const consentResolver = deps.consentResolver;
  await consentResolver.recordConsent?.(session.subject, transaction.clientId, grantedScope);
  await consentResolver.recordGrant?.(
    session.subject,
    transaction.clientId,
    grant.grantId,
  );
  // [^consent.record-consent.1]
  await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
  await authSessionStore.delete(transactionId);
}
