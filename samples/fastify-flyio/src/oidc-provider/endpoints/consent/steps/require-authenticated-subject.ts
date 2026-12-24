import type { AuthSessionInfo } from '../../../store.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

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
