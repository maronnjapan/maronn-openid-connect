import type { SqlDatabase } from './database.js';
import { createDatabase as createInstanceDatabase } from './instance.js';

export type { SqlDatabase as Database } from './database.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createDatabase: (request?: any) => SqlDatabase = createInstanceDatabase;
export { createProviderStores } from './stores.js';
export { createClientKeyResolver, createClientResolver, registerClient } from './clients.js';
export { registerUser } from './users.js';
