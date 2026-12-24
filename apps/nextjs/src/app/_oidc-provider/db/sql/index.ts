import type { SqlDatabase } from './database';
import { createDatabase as createInstanceDatabase } from './instance';

export type { SqlDatabase as Database } from './database';

export function createDatabase(): SqlDatabase {
  let database: SqlDatabase | undefined;
  const open = (): SqlDatabase => (database ??= createInstanceDatabase());
  return {
    all: (statement) => open().all(statement),
    run: (statement) => open().run(statement),
  };
}
export { createProviderStores } from './stores';
export { createClientKeyResolver, createClientResolver, registerClient } from './clients';
export { registerUser } from './users';
