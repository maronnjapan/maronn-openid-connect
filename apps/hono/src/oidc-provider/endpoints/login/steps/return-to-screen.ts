import { buildClearedTransactionCookie, buildSessionCookie } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { LoginTransaction } from '../../../login-progress.js';
import type { LoginReturn } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'return-to-screen',
  endpoint: 'login',
  kind: 'dispatch',
  label: 'ログインを求めた OP の画面へ戻す',
  function: 'returnToScreen',
  consumes: ['transactionId', 'transaction', 'sessionId'],
  produces: [],
  removable: false,
});

export async function returnToScreen(
  deps: Pick<ProviderDependencies, 'config' | 'transactionStore'>,
  transactionId: string,
  transaction: LoginTransaction,
  sessionId: string,
): Promise<LoginReturn | undefined> {
  if (transaction.returnTo === undefined) return undefined;
  // [^login.return-to-screen.1]
  await deps.transactionStore.delete('auth_txn:' + transactionId);
  return {
    kind: 'returned',
    location: new URL(transaction.returnTo, deps.config.issuer).toString(),
    cookies: [buildSessionCookie(sessionId), buildClearedTransactionCookie()],
  };
}
