// Applies drizzle/ migrations (schema + seed prices) to DATABASE_URL.
// Usage: DATABASE_URL=postgres://... pnpm db:migrate
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, migrationsFolder } from '../src/db/client.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
if (url.startsWith('pglite:')) {
  const db = await createDb(url); // PGlite migrates on open
  await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
} else {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: migrationsFolder() });
  await pool.end();
}
console.log('Database is up to date.');
