import {
  AuthorizationError,
  completeAuthTransaction,
  isImplicitResponseType,
  type AuthTransaction,
} from '../../../core/index.js';
import { buildClearedTransactionCookie } from '../../../cookies.js';
import {
  restoreResponseMode,
  type AuthorizationResponseParameters,
  type ResponseModeTransaction,
} from '../../../endpoints/authorize/response-mode.js';
import type { ConsentOutcome } from '../../../endpoints/consent/screen.js';
import { recordConsentDecision } from '../../../endpoints/consent/steps/record-consent.js';
import { step } from '../../../endpoints/step.js';
import { idTokenSidOf } from '../../../logged-in-clients.js';
import { sessionResponseExtrasOf } from '../../../session-response.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import type { ProviderSession } from '../../../session.js';
import { implicitResponseModeOf } from '../response-mode.js';
import { issueImplicitTokens } from '../tokens.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'issue-implicit-response',
  endpoint: 'consent',
  feature: 'implicit-flow',
  kind: 'dispatch',
  label: 'インプリシットフロー: トークンを直接発行する',
  spec: 'OIDC Core 1.0 §3.2.2.5',
  function: 'issueImplicitConsentResponse',
  consumes: ['transactionId', 'transaction', 'session', 'issuer'],
  produces: ['outcome'],
  removable: false,
});

export async function issueImplicitConsentResponse(
  deps: ProviderDependencies,
  input: {
    transactionId: string;
    transaction: AuthTransaction;
    session: ProviderSession;
    issuer: string;
  },
): Promise<ConsentOutcome | undefined> {
  const { transactionId, transaction, session, issuer } = input;
  if (!isImplicitResponseType(transaction.responseType)) return undefined;

  const responseMode = implicitResponseModeOf(
    restoreResponseMode(deps, transaction as ResponseModeTransaction),
    issuer,
  );
  const answer = async (
    parameters: AuthorizationResponseParameters,
    cookies: readonly string[] = [],
  ): Promise<ConsentOutcome> => ({
    kind: 'authorization_response',
    response: await responseMode.respond(transaction.redirectUri, parameters),
    cookies: [buildClearedTransactionCookie(), ...cookies],
  });

  const responseParams = await completeAuthTransaction(transactionId, transaction, deps.transactionStore);
  // [^implicit-flow.issue-implicit-response.1]
  const grantedScope = await resolveGrantableScopes(
    transaction.scope.split(' ').filter(Boolean),
    session.subject,
  );

  let issued;
  try {
    issued = await issueImplicitTokens(deps, {
      responseType: transaction.responseType,
      responseParams,
      session,
      grantedScope,
      sid: await idTokenSidOf(session.sessionId),
    });
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    return answer({ error: error.error, error_description: error.errorDescription, state: transaction.state });
  }

  // [^implicit-flow.issue-implicit-response.2]
  await recordConsentDecision(deps, transactionId, transaction, session, issued, grantedScope);
  // [^implicit-flow.issue-implicit-response.3]
  const extras = await sessionResponseExtrasOf(session.sessionId, {
    clientId: transaction.clientId,
    redirectUri: transaction.redirectUri,
  });
  return answer({ ...extras.parameters, ...issued.parameters }, extras.cookies);
}
