/**
 * The database of the provider (--db kv): a key-value store (keys.ts) such as
 * Redis or Upstash, through the four methods of KvDatabase (database.ts).
 *
 * app.ts reads the provider's data through these functions, and so does the
 * code that sets the provider up (registering clients and users). You write
 * one file, db/instance.ts: createDatabase() returns your store.
 */
import type { KvDatabase } from './database.js';
import { createDatabase as createInstanceDatabase } from './instance.js';

export type { KvDatabase as Database } from './database.js';

/**
 * The database of a request: createDatabase() of db/instance.ts, called with
 * the request (ProviderRequest, ../../edge.ts). An instance.ts whose
 * createDatabase() takes no argument (one database for the process) fits too.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createDatabase: (request?: any) => KvDatabase = createInstanceDatabase;
export { createProviderStores } from './stores.js';
export { createClientKeyResolver, createClientResolver, registerClient } from './clients.js';
export { registerUser } from './users.js';
