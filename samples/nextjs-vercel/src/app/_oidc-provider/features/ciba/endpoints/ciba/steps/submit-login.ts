import { recordCibaLoginFailure, validateCibaLoginSubmission } from '../../../verification';
import {
  buildClearedCibaLoginBindingCookie,
  parseCibaLoginBindingSecret,
} from '../../../cookies';
import { buildSessionCookie } from '../../../../../cookies';
import { cibaConfig } from '../../../config';
import { type CibaOutcome, type CibaLoginSubmission, verificationFailure, listPendingRequests } from '../outcome';
import {
  completedPasswordLogin,
  offersPasswordLogin,
} from '../../../../../endpoints/login/password-login';
import { establishBrowserSession } from '../../../../../endpoints/login/steps/establish-session';
import { step } from '../../../../../endpoints/step';
import { missingLoginMethodsError } from '../../../../../login-policy';
import type { ProviderDependencies } from '../../../../../dependencies';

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

  const user = await userStore.authenticate(username, password);
  if (!user) {
    const failure = await recordCibaLoginFailure(
      transaction,
      loginTransactionStore,
      cibaConfig.maxLoginAttempts,
    );
    if (!failure.canRetry) {
      return { kind: 'locked_out' };
    }
    return {
      kind: 'invalid_credentials',
      loginTransactionId: transaction.id,
      csrfToken: transaction.csrfToken,
      remainingAttempts: failure.remainingAttempts,
    };
  }

  await loginTransactionStore.delete(transaction.id);

  const loginMethods = [completedPasswordLogin()];
  const pending = await listPendingRequests(deps, { subject: user.sub, loginMethods }, input.request);
  if ('kind' in pending) return pending;

  const { sessionId } = await establishBrowserSession(deps, user.sub, loginMethods);
  return {
    kind: 'pending_requests',
    requests: pending.requests,
    cookies: [buildSessionCookie(sessionId), buildClearedCibaLoginBindingCookie(transaction.id)],
  };
}
