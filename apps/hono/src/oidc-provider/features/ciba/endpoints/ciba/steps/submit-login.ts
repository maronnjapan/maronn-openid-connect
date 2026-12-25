import { recordCibaLoginFailure, validateCibaLoginSubmission } from '../../../verification.js';
import {
  buildClearedCibaLoginBindingCookie,
  parseCibaLoginBindingSecret,
} from '../../../cookies.js';
import { buildSessionCookie } from '../../../../../cookies.js';
import { cibaConfig } from '../../../config.js';
import { type CibaOutcome, type CibaLoginSubmission, verificationFailure, listPendingRequests } from '../outcome.js';
import {
  completedPasswordLogin,
  offersPasswordLogin,
} from '../../../../../endpoints/login/password-login.js';
import { establishBrowserSession } from '../../../../../endpoints/login/steps/establish-session.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError } from '../../../../../login-policy.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'submit-login',
  endpoint: 'ciba',
  feature: 'ciba',
  kind: 'validate',
  label: 'このブラウザでエンドユーザーをログインさせる',
  function: 'submitCibaLogin',
  consumes: ['input', 'loginTransaction'],
  produces: ['session'],
  removable: false,
});

export async function submitCibaLogin(
  deps: Pick<
    ProviderDependencies,
    | 'browserSessionStore'
    | 'cibaLoginTransactionStore'
    | 'userStore'
    | 'cibaAuthenticationRequestStore'
    | 'loginMethods'
    | 'loginPolicy'
  >,
  input: CibaLoginSubmission,
): Promise<CibaOutcome> {
  const { loginTransactionId: transactionId, csrfToken, username, password } = input;

  const loginTransactionStore = deps.cibaLoginTransactionStore;
  const userStore = deps.userStore;

  let transaction;
  try {
    transaction = await validateCibaLoginSubmission({
      transactionId,
      csrfToken,
      bindingSecret: parseCibaLoginBindingSecret(input.cookie, transactionId),
      store: loginTransactionStore,
    });
  } catch (error) {
    return verificationFailure(error);
  }
  if (!offersPasswordLogin(deps)) return missingLoginMethodsError();

  // [^ciba.ciba.submit-login.1]
  const user = await userStore.authenticate(username, password);
  if (!user) {
    // [^ciba.ciba.submit-login.2]
    const failure = await recordCibaLoginFailure(
      transaction,
      loginTransactionStore,
      cibaConfig.maxLoginAttempts,
    );
    if (!failure.canRetry) {
      // [^ciba.ciba.submit-login.3]
      return { kind: 'locked_out' };
    }
    return {
      kind: 'invalid_credentials',
      loginTransactionId: transaction.id,
      csrfToken: transaction.csrfToken,
      remainingAttempts: failure.remainingAttempts,
    };
  }

  // [^ciba.ciba.submit-login.4]
  await loginTransactionStore.delete(transaction.id);

  const loginMethods = [completedPasswordLogin()];
  const pending = await listPendingRequests(deps, { subject: user.sub, loginMethods }, input.request);
  // [^ciba.ciba.submit-login.6]
  if ('kind' in pending) return pending;

  const { sessionId } = await establishBrowserSession(deps, user.sub, loginMethods);
  // [^ciba.ciba.submit-login.5]
  return {
    kind: 'pending_requests',
    requests: pending.requests,
    cookies: [buildSessionCookie(sessionId), buildClearedCibaLoginBindingCookie(transaction.id)],
  };
}
