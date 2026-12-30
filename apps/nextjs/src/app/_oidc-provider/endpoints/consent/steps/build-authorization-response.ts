import type { AuthTransaction } from '../../../core';
import { buildClearedTransactionCookie } from '../../../cookies';
import { sessionResponseExtrasOf } from '../../../session-response';
import type { AuthSessionInfo } from '../../../store';
import {
  plainQueryResponse,
  restoreResponseMode,
  type ResponseModeTransaction,
} from '../../authorize/response-mode';
import type { ConsentOutcome } from '../screen';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'build-authorization-response',
  endpoint: 'consent',
  kind: 'transform',
  label: '認可レスポンスを組み立てる',
  spec: 'RFC 9207 §2',
  function: 'buildApprovedConsentRedirect',
  consumes: ['transaction', 'responseParams', 'authCodeData', 'session'],
  produces: ['outcome'],
  removable: false,
});

export async function buildConsentRedirect(
  deps: ProviderDependencies,
  transaction: AuthTransaction,
  redirectUri: string,
  parameters: Record<string, string | undefined>,
  cookies: readonly string[] = [],
): Promise<ConsentOutcome> {
  const responseMode = restoreResponseMode(deps, transaction as ResponseModeTransaction);
  // [^consent.build-authorization-response.1]
  const response = responseMode
    ? await responseMode.respond(redirectUri, parameters)
    : plainQueryResponse(redirectUri, parameters, deps.config.issuer);
  return { kind: 'authorization_response', response, cookies: [buildClearedTransactionCookie(), ...cookies] };
}

export async function buildApprovedConsentRedirect(
  deps: ProviderDependencies,
  transaction: AuthTransaction,
  session: AuthSessionInfo,
  redirectUri: string,
  parameters: Record<string, string | undefined>,
): Promise<ConsentOutcome> {
  const extras = await sessionResponseExtrasOf(session.sessionId, { clientId: transaction.clientId, redirectUri });
  return buildConsentRedirect(deps, transaction, redirectUri, { ...extras.parameters, ...parameters }, extras.cookies);
}
