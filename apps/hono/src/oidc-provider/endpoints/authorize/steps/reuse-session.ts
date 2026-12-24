import {
  type AuthTransaction,
  requiresReauthentication,
  type SessionInfo,
} from '../../../core/index.js';
import { buildTransactionCookie } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import type { SessionRequestInput } from '../../../session.js';
import type { AuthorizationOutcome } from '../outcome.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'reuse-session',
  endpoint: 'authorize',
  kind: 'dispatch',
  label: 'SSO: 有効な OP のセッションを再利用する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'reuseExistingSession',
  calls: ['consentResolver.hasConsent'],
  consumes: ['request', 'edge', 'promptValues', 'transactionId', 'transaction', 'transactionTtlSeconds', 'verifiedHintSubject'],
  produces: [],
  removable: true,
});

export async function reuseExistingSession(
  deps: Pick<ProviderDependencies, 'sessionResolver' | 'consentResolver' | 'authSessionStore'>,
  sessionRequest: SessionRequestInput,
  input: {
    promptValues: string[];
    transactionId: string;
    transaction: AuthTransaction;
    transactionTtlSeconds: number;
    verifiedHintSubject: string | undefined;
  },
): Promise<{ session: SessionInfo } | AuthorizationOutcome | undefined> {
  const { promptValues, transactionId, transaction, transactionTtlSeconds, verifiedHintSubject } = input;
  if (promptValues.includes('login') || promptValues.includes('select_account')) return undefined;
  const sessionResolver = deps.sessionResolver;

  const existingSession = await sessionResolver.resolve(sessionRequest);
  const sessionIsFresh =
    existingSession !== null &&
    (transaction.maxAge === undefined ||
      !requiresReauthentication(transaction.maxAge, existingSession.authTime));
  // [^authorize.reuse-session.1]
  const hintMatchesSession =
    verifiedHintSubject === undefined ||
    (existingSession !== null && verifiedHintSubject === existingSession.subject);
  if (!existingSession || !sessionIsFresh || !hintMatchesSession) return undefined;

  // [^authorize.reuse-session.2]
  const consentResolver = deps.consentResolver;

  // [^authorize.reuse-session.3]
  transaction.scope = (await resolveGrantableScopes(
    transaction.scope.split(' ').filter(Boolean),
    existingSession.subject,
  )).join(' ');
  const requestedScopes = transaction.scope.split(' ').filter(Boolean);
  const consentAlreadyGranted =
    !promptValues.includes('consent') &&
    (await consentResolver.hasConsent(
      existingSession.subject,
      transaction.clientId,
      requestedScopes,
    ));
  if (consentAlreadyGranted) {
    return { session: existingSession };
  }

  const authSessionStore = deps.authSessionStore;
  await authSessionStore.set(transactionId, {
    subject: existingSession.subject,
    authTime: existingSession.authTime,
    sessionId: existingSession.sessionId,
  });
  // [^authorize.reuse-session.4]
  return {
    kind: 'consent',
    transactionId,
    cookies: [buildTransactionCookie(transactionId, transactionTtlSeconds)],
  };
}
