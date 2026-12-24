import type { ProviderRequest } from '../../http.js';
import type { SqlDatabase } from './database.js';

export function createDatabase(_request: ProviderRequest): SqlDatabase {
  throw new Error(
    'db/instance.ts: createDatabase() is not implemented yet. ' +
      'Return the database the OP stores its data in (see the examples in that file).',
  );
}
