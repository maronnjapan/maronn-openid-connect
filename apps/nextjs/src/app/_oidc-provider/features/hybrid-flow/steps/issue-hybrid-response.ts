import {
  AuthorizationError,
  completeAuthTransaction,
  isHybridResponseType,
  type AuthTransaction,
} from '../../../core';
import { buildClearedTransactionCookie } from '../../../cookies';
import {
  restoreResponseMode,
  type AuthorizationResponseParameters,
  type ResponseModeTransaction,
} from '../../../endpoints/authorize/response-mode';
import type { ConsentOutcome } from '../../../endpoints/consent/screen';
import { recordConsentDecision } from '../../../endpoints/consent/steps/record-consent';
import { step } from '../../../endpoints/step';
import { idTokenSidOf } from '../../../logged-in-clients';
import { sessionResponseExtrasOf } from '../../../session-response';
import { resolveGrantableScopes } from '../../../scopes';
import type { ProviderSession } from '../../../session';
import { createFragmentResponseMode } from '../../implicit-flow/response-mode';
import { confirmationOf } from '../../../token-binding';
import { issueHybridTokens } from '../tokens';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'issue-hybrid-response',
  endpoint: 'consent',
  feature: 'hybrid-flow',
  kind: 'dispatch',
  label: 'ハイブリッドフロー: コードとトークンを発行する',
  spec: 'OIDC Core 1.0 §3.3.2.5',
  function: 'issueHybridConsentResponse',
  consumes: ['transactionId', 'transaction', 'session', 'issuer'],
  produces: ['outcome'],
  removable: false,
});

export async function issueHybridConsentResponse(
  deps: ProviderDependencies,
  input: {
    transactionId: string;
    transaction: AuthTransaction;
    session: ProviderSession;
    issuer: string;
  },
): Promise<ConsentOutcome | undefined> {
  const { transactionId, transaction, session, issuer } = input;
  if (!isHybridResponseType(transaction.responseType)) return undefined;

  const responseMode =
    restoreResponseMode(deps, transaction as ResponseModeTransaction) ?? createFragmentResponseMode({ issuer });
  const answer = async (
    parameters: AuthorizationResponseParameters,
    cookies: readonly string[] = [],
  ): Promise<ConsentOutcome> => ({
    kind: 'authorization_response',
    response: await responseMode.respond(transaction.redirectUri, parameters),
    cookies: [buildClearedTransactionCookie(), ...cookies],
  });

  const responseParams = await completeAuthTransaction(transactionId, transaction, deps.transactionStore);
  // [^hybrid-flow.issue-hybrid-response.1]
  const grantedScope = await resolveGrantableScopes(
    transaction.scope.split(' ').filter(Boolean),
    session.subject,
  );

  let issued;
  try {
    issued = await issueHybridTokens(deps, {
      responseType: transaction.responseType,
      responseParams,
      session,
      grantedScope,
      codeConfirmation: confirmationOf(transaction),
      sid: await idTokenSidOf(session.sessionId),
    });
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    return answer({ error: error.error, error_description: error.errorDescription, state: transaction.state });
  }

  // [^hybrid-flow.issue-hybrid-response.2]
  await recordConsentDecision(deps, transactionId, transaction, session, issued, grantedScope);
  // [^hybrid-flow.issue-hybrid-response.3]
  const extras = await sessionResponseExtrasOf(session.sessionId, {
    clientId: transaction.clientId,
    redirectUri: transaction.redirectUri,
  });
  return answer({ ...extras.parameters, ...issued.parameters }, extras.cookies);
}
