import type { AuthTransaction } from '../../../core';
import { completedLoginMethodsOf } from '../../../login-progress';
import type { ProviderSession } from '../../../session';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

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
