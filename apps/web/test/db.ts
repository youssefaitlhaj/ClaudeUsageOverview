import { createDb, type Db } from '../src/db/client.ts';

/** Fresh in-memory Postgres (PGlite), migrated and seeded with prices. */
export function makeTestDb(): Promise<Db> {
  return createDb('pglite:memory');
}
