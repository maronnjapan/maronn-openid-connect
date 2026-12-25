import type { AuthTransaction } from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { loginProgressOf, saveLoginProgress } from '../../../login-progress.js';
import { isLoginMethodOffered, loginMethodInputOf } from '../login-method.js';
import { PASSWORD_LOGIN_ID } from '../password-login.js';
import type { LoginContinuation, LoginSubmission } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'authenticate-user',
  endpoint: 'login',
  kind: 'validate',
  label: '選ばれたログイン方式で、エンドユーザーを認証する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'authenticateEndUser',
  calls: ['loginMethod.authenticate'],
  consumes: ['input', 'transactionId', 'transaction'],
  produces: ['user'],
  removable: false,
});

export interface AuthenticatedUser {
  kind: 'authenticated';
  method: string;
  subject: string;
  amr: readonly string[];
}

export async function authenticateEndUser(
  deps: ProviderDependencies,
  transactionId: string,
  transaction: AuthTransaction,
  submission: Pick<LoginSubmission, 'loginMethod' | 'form' | 'request'>,
): Promise<AuthenticatedUser | LoginContinuation | { kind: 'failed' }> {
  // [^login.authenticate-user.1]
  const id = submission.loginMethod || PASSWORD_LOGIN_ID;
  const method = deps.loginMethods.find((candidate) => candidate.id === id);
  // [^login.authenticate-user.2]
  if (method?.authenticate === undefined || !isLoginMethodOffered(transaction, id)) {
    return { kind: 'continue', transactionId };
  }
  const input = await loginMethodInputOf(method, transactionId, transaction, submission.request);
  if ((await method.describe(deps, input)) === undefined) return { kind: 'continue', transactionId };

  const result = await method.authenticate(deps, { ...input, form: submission.form });
  if (result.kind === 'authenticated') {
    return { kind: 'authenticated', method: id, subject: result.subject, amr: result.amr ?? [] };
  }
  if (result.kind === 'continue') {
    // [^login.authenticate-user.3]
    const progress = loginProgressOf(transaction);
    const states = { ...progress.states, [id]: result.state };
    await saveLoginProgress(deps.transactionStore, transactionId, transaction, { ...progress, states });
    return { kind: 'continue', transactionId };
  }
  return { kind: 'failed' };
}
