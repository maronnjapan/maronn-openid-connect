import {
  type AuthTransaction,
  completeAuthTransaction,
  createAuthorizationCode,
} from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { idTokenSidOf, recordLoggedInClient } from '../../../logged-in-clients.js';
import { loginAmrOf, type ProviderSession } from '../../../session.js';
import { sessionResponseExtrasOf } from '../../../session-response.js';
import { confirmationRecordOf } from '../../../token-binding.js';
import { type AuthorizationOutcome, buildSuccessResponse } from '../outcome.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { responseTypeHandlerOf } from '../response-type.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'issue-authorization-code',
  endpoint: 'authorize',
  kind: 'issue',
  label: '認可コードを発行し、認可レスポンスを組み立てる',
  spec: 'OIDC Core 1.0 §3.1.2.5 / RFC 9207 §2',
  function: 'issueAuthorizationCodeResponse',
  calls: ['consentResolver.recordGrant'],
  consumes: ['transactionId', 'transaction', 'session', 'issuer', 'responseMode'],
  optional: ['responseMode'],
  produces: [],
  removable: false,
  calledFrom: ['authenticate-silently', 'reuse-session'],
});

export async function issueAuthorizationCodeResponse(
  deps: ProviderDependencies,
  input: {
    transactionId: string;
    transaction: AuthTransaction;
    session: ProviderSession;
    issuer: string;
    responseMode: AuthorizationResponseMode | undefined;
  },
): Promise<AuthorizationOutcome> {
  const { transactionId, transaction, session, issuer, responseMode } = input;

  // [^authorize.issue-authorization-code.1]
  const responseType = responseTypeHandlerOf(transaction.responseType);
  if (responseType) {
    const outcome = await responseType.respond(deps, {
      ...input,
      sid: await idTokenSidOf(session.sessionId),
      extras: await sessionResponseExtrasOf(session.sessionId, {
        clientId: transaction.clientId,
        redirectUri: transaction.redirectUri,
      }),
    });
    await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
    return outcome;
  }

  const transactionStore = deps.transactionStore;
  const authCodeStore = deps.authCodeStore;
  const consentResolver = deps.consentResolver;
  const config = deps.config;

  const grantedScope = transaction.scope.split(' ').filter(Boolean);

  // [^authorize.issue-authorization-code.2]
  const responseParams = await completeAuthTransaction(
    transactionId,
    transaction,
    transactionStore,
  );
  const authCodeData = await createAuthorizationCode({
    authorizationResponse: { ...responseParams, scope: grantedScope },
    subject: session.subject,
    authTime: session.authTime,
    loginAmr: loginAmrOf(session),
    sessionId: session.sessionId,
    ttlSeconds: config.authorizationCodeTtl,
  });
  // [^authorize.issue-authorization-code.3]
  await authCodeStore.set(authCodeData.code, { ...authCodeData, ...confirmationRecordOf(transaction) });
  await consentResolver?.recordGrant?.(
    session.subject,
    transaction.clientId,
    authCodeData.grantId,
  );
  // [^authorize.issue-authorization-code.4]
  await recordLoggedInClient(deps, session.sessionId, transaction.clientId);

  // [^authorize.issue-authorization-code.5]
  const extras = await sessionResponseExtrasOf(session.sessionId, {
    clientId: transaction.clientId,
    redirectUri: transaction.redirectUri,
  });
  return {
    kind: 'authorization_response',
    response: await buildSuccessResponse(
      responseMode, transaction.redirectUri,
      authCodeData.code,
      transaction.state,
      issuer,
      extras.parameters,
    ),
    cookies: extras.cookies,
  };
}
