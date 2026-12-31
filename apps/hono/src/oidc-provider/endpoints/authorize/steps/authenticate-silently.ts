import {
  type AuthTransaction,
  AuthorizationError,
  resolvePromptNoneSession,
  validatePromptNoneIdTokenHint,
  validatePromptNoneConsent,
  requiresReauthentication,
} from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { evaluateLoginPolicy, loginPolicyInputOf } from '../../../login-policy.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import type { ProviderSession, SessionRequestInput } from '../../../session.js';
import { type AuthorizationOutcome, buildErrorResponse } from '../outcome.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'authenticate-silently',
  endpoint: 'authorize',
  kind: 'dispatch',
  label: 'prompt=none: 画面を出さずに認証する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'completePromptNoneRequest',
  consumes: ['request', 'edge', 'transactionId', 'transaction', 'verifiedHintSubject', 'issuer', 'responseMode'],
  optional: ['responseMode'],
  produces: [],
  removable: true,
});

export async function completePromptNoneRequest(
  deps: Pick<
    ProviderDependencies,
    'transactionStore' | 'sessionResolver' | 'consentResolver' | 'loginMethods' | 'loginPolicy'
  >,
  sessionRequest: SessionRequestInput,
  input: {
    transactionId: string;
    transaction: AuthTransaction;
    verifiedHintSubject: string | undefined;
    issuer: string;
    responseMode: AuthorizationResponseMode | undefined;
  },
): Promise<{ session: ProviderSession } | AuthorizationOutcome | undefined> {
  const { transactionId, transaction, verifiedHintSubject, issuer, responseMode } = input;
  // [^authorize.validate-prompt-combination.1]
  const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!promptValues.includes('none')) return undefined;

  const transactionStore = deps.transactionStore;
  const sessionResolver = deps.sessionResolver;
  const consentResolver = deps.consentResolver;
  const errorResponse = async (error: string, description: string): Promise<AuthorizationOutcome> => {
    await transactionStore.delete('auth_txn:' + transactionId);
    return {
      kind: 'authorization_response',
      response: await buildErrorResponse(responseMode, transaction.redirectUri, error, transaction.state, description, issuer),
    };
  };

  let session: ProviderSession;
  try {
    // [^authorize.authenticate-silently.1]
    session = await resolvePromptNoneSession(transaction, sessionResolver, sessionRequest);

    // [^authorize.authenticate-silently.2]
    validatePromptNoneIdTokenHint(transaction, session, verifiedHintSubject);

    // [^authorize.authenticate-silently.6]
    const requirement = await evaluateLoginPolicy(deps, loginPolicyInputOf(transaction, session, sessionRequest));
    if (!requirement.complete) {
      return errorResponse('login_required', 'The session lacks a login method that this request requires');
    }

    // [^authorize.authenticate-silently.3]
    transaction.scope = (await resolveGrantableScopes(
      transaction.scope.split(' ').filter(Boolean),
      session.subject,
    )).join(' ');

    // [^authorize.authenticate-silently.4]
    await validatePromptNoneConsent(transaction, session, consentResolver);
  } catch (promptError) {
    if (promptError instanceof AuthorizationError) {
      return errorResponse(promptError.error, promptError.errorDescription ?? '');
    }
    const serverDescription =
      promptError instanceof Error && promptError.message
        ? promptError.message
        : 'Unexpected error while evaluating prompt=none';
    return errorResponse('server_error', serverDescription);
  }

  // [^authorize.authenticate-silently.5]
  if (transaction.maxAge !== undefined && requiresReauthentication(transaction.maxAge, session.authTime)) {
    return errorResponse('login_required', 'Session exceeds the requested max_age; re-authentication required');
  }

  return { session };
}
