import type { AuthTransaction } from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { evaluateLoginPolicy, loginPolicyInputOf } from '../../../login-policy.js';
import { loginProgressOf, saveCompletedLogin, saveLoginProgress } from '../../../login-progress.js';
import type { CompletedLoginMethod, SessionRequestInput } from '../../../session.js';
import { isLoginMethodOffered } from '../login-method.js';
import type { LoginContinuation, LoginError } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'decide-login-completion',
  endpoint: 'login',
  kind: 'decide',
  label: 'ログインを終えるか、次の方式を求めるかを決める',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'decideLoginCompletion',
  consumes: ['input', 'transactionId', 'transaction', 'user'],
  produces: ['login'],
  removable: false,
});

export async function decideLoginCompletion(
  deps: Pick<ProviderDependencies, 'loginMethods' | 'loginPolicy' | 'transactionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
  user: { method: string; subject: string; amr: readonly string[] },
  request: SessionRequestInput,
): Promise<{ kind: 'complete'; loginMethods: readonly CompletedLoginMethod[] } | LoginContinuation | LoginError> {
  const { method, subject, amr } = user;
  // [^login.decide-login-completion.1]
  if (!isLoginMethodOffered(transaction, method)) return { kind: 'continue', transactionId };
  const progress = loginProgressOf(transaction);
  // [^login.decide-login-completion.2]
  if (progress.subject !== undefined && progress.subject !== subject) {
    return {
      kind: 'error',
      error: 'This login method belongs to another account. Start again from the application.',
      statusCode: 403,
    };
  }

  const loginMethods = [...progress.completed, { method, amr, time: Math.floor(Date.now() / 1000) }];
  const requirement = await evaluateLoginPolicy(
    deps,
    loginPolicyInputOf(transaction, { subject, loginMethods }, request),
  );
  if (!requirement.complete) {
    await saveLoginProgress(deps.transactionStore, transactionId, transaction, {
      subject,
      completed: loginMethods,
      next: requirement.next,
    });
    return { kind: 'continue', transactionId };
  }

  // [^login.decide-login-completion.3]
  await saveCompletedLogin(deps.transactionStore, transactionId, transaction, loginMethods);
  return { kind: 'complete', loginMethods };
}
