import type { AuthTransaction } from '../../../core/index.js';
import { completedLoginMethodsOf } from '../../../login-progress.js';
import type { ProviderSession } from '../../../session.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'require-authenticated-subject',
  endpoint: 'consent',
  kind: 'resolve',
  label: 'ログイン済みのサブジェクトを取り出す',
  function: 'requireAuthenticatedSubject',
  consumes: ['transactionId', 'transaction'],
  produces: ['session'],
  removable: false,
});

export async function requireAuthenticatedSubject(
  deps: Pick<ProviderDependencies, 'authSessionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<ProviderSession | undefined> {
  const authSessionStore = deps.authSessionStore;
  const session = (await authSessionStore.get(transactionId)) ?? undefined;
  const loginMethods = completedLoginMethodsOf(transaction);
  return session === undefined || loginMethods === undefined ? session : { ...session, loginMethods };
}
