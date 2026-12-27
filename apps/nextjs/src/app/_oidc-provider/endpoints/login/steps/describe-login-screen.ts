import type { AuthTransaction } from '../../../core';
import { resolveClientDisplay } from '../../../client-display';
import type { ProviderDependencies } from '../../../dependencies';
import type { SessionRequestInput } from '../../../session';
import { isLoginMethodOffered, loginMethodInputOf, type LoginMethodDisplay } from '../login-method';
import type { LoginScreen } from '../screen';
import { step } from '../../step';

export const meta = step({
  id: 'describe-login-screen',
  endpoint: 'login',
  kind: 'transform',
  label: 'ログイン画面の表示内容を組み立てる',
  spec: 'OIDC Core 1.0 §3.1.2.1 (login_hint) / OIDC Dynamic Client Registration 1.0 §2',
  function: 'describeLoginScreen',
  consumes: ['input', 'transactionId', 'transaction'],
  produces: ['screen'],
  removable: false,
});

export async function describeLoginScreen(
  deps: ProviderDependencies,
  transactionId: string,
  transaction: AuthTransaction,
  request: SessionRequestInput,
): Promise<LoginScreen> {
  const loginMethods: LoginMethodDisplay[] = [];
  for (const method of deps.loginMethods) {
    if (!isLoginMethodOffered(transaction, method.id)) continue;
    const input = await loginMethodInputOf(method, transactionId, transaction, request);
    const display = await method.describe(deps, input);
    if (display !== undefined) loginMethods.push({ id: method.id, display });
  }
  return {
    kind: 'screen',
    transactionId,
    csrfToken: transaction.csrfToken,
    loginHint: transaction.loginHint,
    client: await resolveClientDisplay(deps.clientResolver, deps.config, transaction.clientId),
    loginMethods,
  };
}
