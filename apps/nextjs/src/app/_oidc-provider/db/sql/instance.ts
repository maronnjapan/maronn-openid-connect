import type { SqlDatabase } from './database';

export function createDatabase(): SqlDatabase {
  throw new Error(
    'db/instance.ts: createDatabase() is not implemented yet. ' +
      'Return the database the OP stores its data in (see the examples in that file).',
  );
}
