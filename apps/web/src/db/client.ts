import { join } from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const migrationsFolder = () => join(process.cwd(), 'drizzle');

/**
 * `pglite:memory` / `pglite:<dir>` → embedded Postgres (dev, tests, e2e), migrated on open.
 * Anything else → node-postgres pool (Neon in production; migrate with `pnpm db:migrate`).
 */
export async function createDb(url: string): Promise<Db> {
  if (url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const target = url.slice('pglite:'.length);
    if (target !== 'memory') (await import('node:fs')).mkdirSync(target, { recursive: true });
    const db = drizzle(new PGlite(target === 'memory' ? undefined : target), { schema });
    await migrate(db, { migrationsFolder: migrationsFolder() });
    return db as unknown as Db;
  }
  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  return drizzle(new Pool({ connectionString: url, max: 5 }), { schema }) as unknown as Db;
}

// Kept on globalThis: Next loads route handlers and pages as separate module copies, and
// two PGlite instances on one data directory would not see each other's writes.
const holder = globalThis as typeof globalThis & { __cuoDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (use pglite:.data/dev locally)');
  holder.__cuoDb ??= createDb(url).catch((e) => {
    holder.__cuoDb = undefined;
    throw e;
  });
  return holder.__cuoDb;
}
