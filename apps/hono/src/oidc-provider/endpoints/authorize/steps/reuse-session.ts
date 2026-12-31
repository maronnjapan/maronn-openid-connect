import {
  type AuthTransaction,
  getAuthTransaction,
  requiresReauthentication,
} from '../../../core/index.js';
import { buildTransactionCookie } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { evaluateLoginPolicy, loginPolicyInputOf } from '../../../login-policy.js';
import { saveCompletedLogin, saveLoginProgress } from '../../../login-progress.js';
import { resolveGrantableScopes } from '../../../scopes.js';
import type { ProviderSession, SessionRequestInput } from '../../../session.js';
import type { AuthorizationOutcome } from '../outcome.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'reuse-session',
  endpoint: 'authorize',
  kind: 'dispatch',
  label: 'SSO: 有効な OP のセッションを再利用する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'reuseExistingSession',
  consumes: ['request', 'edge', 'transactionId', 'transaction', 'transactionTtlSeconds', 'verifiedHintSubject'],
  produces: [],
  removable: true,
});

export async function reuseExistingSession(
  deps: Pick<
    ProviderDependencies,
    'sessionResolver' | 'consentResolver' | 'authSessionStore' | 'transactionStore' | 'loginMethods' | 'loginPolicy'
  >,
  sessionRequest: SessionRequestInput,
  input: {
    transactionId: string;
    transaction: AuthTransaction;
    transactionTtlSeconds: number;
    verifiedHintSubject: string | undefined;
  },
): Promise<{ session: ProviderSession } | AuthorizationOutcome | undefined> {
  const { transactionId, transaction, transactionTtlSeconds, verifiedHintSubject } = input;
  // [^authorize.validate-prompt-combination.1]
  const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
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

  const { subject, authTime, sessionId, loginMethods } = existingSession;
  const requirement = await evaluateLoginPolicy(
    deps,
    loginPolicyInputOf(transaction, existingSession, sessionRequest),
  );
  if (!requirement.complete) {
    // [^authorize.reuse-session.5]
    if (loginMethods !== undefined && requirement.next !== undefined) {
      const stored = await getAuthTransaction(transactionId, deps.transactionStore);
      await saveLoginProgress(deps.transactionStore, transactionId, stored, {
        subject,
        completed: loginMethods,
        next: requirement.next,
      });
    }
    return undefined;
  }

  // [^authorize.reuse-session.2]
  const consentResolver = deps.consentResolver;

  // [^authorize.reuse-session.3]
  transaction.scope = (await resolveGrantableScopes(
    transaction.scope.split(' ').filter(Boolean),
    subject,
  )).join(' ');
  const requestedScopes = transaction.scope.split(' ').filter(Boolean);
  const consentAlreadyGranted =
    !promptValues.includes('consent') &&
    (await consentResolver.hasConsent(
      subject,
      transaction.clientId,
      requestedScopes,
    ));
  if (consentAlreadyGranted) {
    return { session: existingSession };
  }

  const authSessionStore = deps.authSessionStore;
  await authSessionStore.set(transactionId, { subject, authTime, sessionId });
  // [^authorize.reuse-session.6]
  if (loginMethods !== undefined) {
    const stored = await getAuthTransaction(transactionId, deps.transactionStore);
    await saveCompletedLogin(deps.transactionStore, transactionId, stored, loginMethods);
  }
  // [^authorize.reuse-session.4]
  return {
    kind: 'consent',
    transactionId,
    cookies: [buildTransactionCookie(transactionId, transactionTtlSeconds)],
  };
}
