import { buildTransactionCookie, parseSessionId } from './cookies.js';
import { generateRandomString } from './core/index.js';
import type { ProviderDependencies } from './dependencies.js';
import { evaluateLoginPolicy, loginPolicyInputOf } from './login-policy.js';
import type { LoginTransaction } from './login-progress.js';
import type { ProviderSession, SessionRequestInput } from './session.js';

const SCREEN_LOGIN_TTL_SECONDS = 10 * 60;

export interface ScreenLogin {
  clientId: string;
  scope: readonly string[];
  acrValues?: string;
  returnTo: string;
}

export interface LoginRedirection {
  kind: 'login';
  transactionId: string;
  cookies: string[];
}

export async function requireScreenLogin(
  deps: Pick<
    ProviderDependencies,
    'config' | 'browserSessionStore' | 'transactionStore' | 'loginMethods' | 'loginPolicy'
  >,
  request: SessionRequestInput,
  screen: ScreenLogin,
): Promise<{ kind: 'session'; session: ProviderSession } | LoginRedirection> {
  const transaction = screenLoginTransactionOf(screen, deps.config.issuer);
  const sessionId = parseSessionId(request.cookie);
  const session = sessionId ? await deps.browserSessionStore.get(sessionId) : undefined;
  if (session) {
    const requirement = await evaluateLoginPolicy(deps, loginPolicyInputOf(transaction, session, request));
    if (requirement.complete) return { kind: 'session', session };
    // [^screen-login.1]
    if (requirement.next !== undefined) {
      const { subject, loginMethods: completed = [] } = session;
      transaction.loginProgress = { subject, completed, next: requirement.next };
    }
  }

  const transactionId = generateRandomString(32);
  await deps.transactionStore.put('auth_txn:' + transactionId, transaction, SCREEN_LOGIN_TTL_SECONDS);
  return {
    kind: 'login',
    transactionId,
    cookies: [buildTransactionCookie(transactionId, SCREEN_LOGIN_TTL_SECONDS)],
  };
}

function screenLoginTransactionOf(screen: ScreenLogin, issuer: string): LoginTransaction {
  const now = Date.now();
  return {
    clientId: screen.clientId,
    scope: screen.scope.join(' '),
    acrValues: screen.acrValues,
    returnTo: screen.returnTo,
    // [^screen-login.2]
    redirectUri: new URL(screen.returnTo, issuer).toString(),
    redirectUriExplicit: true,
    responseType: 'none',
    csrfToken: generateRandomString(32),
    createdAt: now,
    expiresAt: now + SCREEN_LOGIN_TTL_SECONDS * 1000,
    failedAttempts: 0,
  };
}
