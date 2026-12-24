import type { ProviderRequest } from '../../http.js';
import type { KvDatabase } from './database.js';

export function createDatabase(_request: ProviderRequest): KvDatabase {
  throw new Error(
    'db/instance.ts: createDatabase() is not implemented yet. ' +
      'Return the key-value store the OP keeps its data in (see the examples in that file).',
  );
}
