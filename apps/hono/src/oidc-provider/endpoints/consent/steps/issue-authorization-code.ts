import {
  completeAuthTransaction,
  createAuthorizationCode,
  type AuthTransaction,
} from '../../../core/index.js';
import { confirmationRecordOf } from '../../../token-binding.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import { loginAmrOf, type ProviderSession } from '../../../session.js';
import type { ConsentedAuthorization } from '../screen.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'issue-authorization-code',
  endpoint: 'consent',
  kind: 'issue',
  label: '認可コードを発行する',
  spec: 'OIDC Core 1.0 §3.1.2.5 / §3.1.3.1',
  function: 'issueConsentedAuthorizationCode',
  consumes: ['transactionId', 'transaction', 'session'],
  produces: ['responseParams', 'authCodeData', 'grantedScope'],
  removable: false,
});

export async function issueConsentedAuthorizationCode(
  deps: Pick<ProviderDependencies, 'config' | 'transactionStore' | 'authCodeStore'>,
  transactionId: string,
  transaction: AuthTransaction,
  session: ProviderSession,
): Promise<ConsentedAuthorization> {
  const config = deps.config;
  const transactionStore = deps.transactionStore;
  const authCodeStore = deps.authCodeStore;
  const responseParams = await completeAuthTransaction(transactionId, transaction, transactionStore);
  // [^consent.issue-authorization-code.1]
  const grantedScope = await resolveGrantableScopes(
    transaction.scope.split(' ').filter(Boolean),
    session.subject,
  );
  const authCodeData = await createAuthorizationCode({
    authorizationResponse: { ...responseParams, scope: grantedScope },
    subject: session.subject,
    authTime: session.authTime,
    loginAmr: loginAmrOf(session),
    sessionId: session.sessionId,
    ttlSeconds: config.authorizationCodeTtl,
  });
  // [^consent.issue-authorization-code.2]
  await authCodeStore.set(authCodeData.code, { ...authCodeData, ...confirmationRecordOf(transaction) });
  return { responseParams, authCodeData, grantedScope };
}
