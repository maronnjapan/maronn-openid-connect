import type { AuthSessionInfo } from '../../../store';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'require-authenticated-subject',
  endpoint: 'consent',
  kind: 'resolve',
  label: 'ログイン済みのサブジェクトを取り出す',
  function: 'requireAuthenticatedSubject',
  consumes: ['transactionId'],
  produces: ['session'],
  removable: false,
});

export async function requireAuthenticatedSubject(
  deps: Pick<ProviderDependencies, 'authSessionStore'>,
  transactionId: string,
): Promise<AuthSessionInfo | undefined> {
  const authSessionStore = deps.authSessionStore;
  return (await authSessionStore.get(transactionId)) ?? undefined;
}
