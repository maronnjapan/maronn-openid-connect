import type { KvDatabase } from './database';
import { createDatabase as createInstanceDatabase } from './instance';

export type { KvDatabase as Database } from './database';

export function createDatabase(): KvDatabase {
  let store: KvDatabase | undefined;
  const open = (): KvDatabase => (store ??= createInstanceDatabase());
  return {
    get: (key) => open().get(key),
    set: (key, value, ttlSeconds) => open().set(key, value, ttlSeconds),
    setIfAbsent: (key, value, ttlSeconds) => open().setIfAbsent(key, value, ttlSeconds),
    delete: (key) => open().delete(key),
  };
}
export { createProviderStores } from './stores';
export { createClientKeyResolver, createClientResolver, registerClient } from './clients';
export { registerUser } from './users';
