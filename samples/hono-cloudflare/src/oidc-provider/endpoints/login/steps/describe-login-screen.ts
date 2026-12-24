import type { AuthTransaction } from '../../../core/index.js';
import { resolveClientDisplay } from '../../../client-display.js';
import { features } from '../../../features/enabled.js';
import { loginMethodsOf } from '../../../features/feature.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { LoginMethodDisplay } from '../login-method.js';
import type { LoginScreen } from '../screen.js';
import { step } from '../../step.js';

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
