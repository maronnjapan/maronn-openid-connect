import type { ProviderDependencies } from '../../../dependencies.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'authenticate-user',
  endpoint: 'login',
  kind: 'validate',
  label: '認証情報を確かめる',
  function: 'authenticateEndUser',
  calls: ['userStore.authenticate'],
  consumes: ['username', 'password'],
  produces: ['user'],
  removable: false,
});

/**
 * 認証情報を確かめ、エンドユーザーの `sub` を返す。
 *
 * 依存のユーザーストアの `authenticate()` を呼ぶ。
 * 認証情報が誤っていれば `undefined` を返す。
 */
export async function authenticateEndUser(
  deps: Pick<ProviderDependencies, 'userStore'>,
  username: string,
  password: string,
): Promise<{ sub: string } | undefined> {
  return (await deps.userStore.authenticate(username, password)) ?? undefined;
}
