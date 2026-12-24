import type { AuthTransaction } from '../../../core';
import { resolveClientDisplay } from '../../../client-display';
import { features } from '../../../features/enabled';
import { loginMethodsOf } from '../../../features/feature';
import type { ProviderDependencies } from '../../../dependencies';
import type { LoginMethodDisplay } from '../login-method';
import type { LoginScreen } from '../screen';
import { step } from '../../step';

export const meta = step({
  id: 'describe-login-screen',
  endpoint: 'login',
  kind: 'transform',
  label: 'ログイン画面の表示内容を組み立てる',
  spec: 'OIDC Core 1.0 §3.1.2.1 (login_hint) / OIDC Dynamic Client Registration 1.0 §2',
  function: 'describeLoginScreen',
  consumes: ['transaction'],
  produces: ['screen'],
  removable: false,
});

export async function describeLoginScreen(
  deps: ProviderDependencies,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<LoginScreen> {
  const loginMethods: LoginMethodDisplay[] = [];
  for (const method of loginMethodsOf(features)) {
    const display = await method.describe(deps, { transactionId, transaction });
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
