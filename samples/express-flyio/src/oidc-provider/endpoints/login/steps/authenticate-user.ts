import { step } from '../../step.js';
import type { UserStorage } from '../../../store.js';
import type { ProviderDependencies } from '../../../dependencies.js';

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

export async function authenticateEndUser(
  deps: Pick<ProviderDependencies, 'userStore'>,
  username: string,
  password: string,
): Promise<{ sub: string } | undefined> {
  const userStore: UserStorage = deps.userStore;
  return (await userStore.authenticate(username, password)) ?? undefined;
}
