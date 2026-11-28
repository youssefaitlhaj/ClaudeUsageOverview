import 'server-only';
import { getDb, type Db } from '@/db/client';
import { requireOwner } from '@/lib/auth';
import { getSetting, type Plan } from '@/lib/settings';

export interface PageContext {
  db: Db;
  tz: string;
  plan: Plan;
}

/** Every owner page starts here: auth check, then the db and the owner's preferences. */
export async function pageContext(): Promise<PageContext> {
  await requireOwner();
  const db = await getDb();
  const [tz, plan] = await Promise.all([getSetting(db, 'timezone'), getSetting(db, 'plan')]);
  return { db, tz, plan };
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function readParams(sp: SearchParams): Promise<Record<string, string | undefined>> {
  const raw = await sp;
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}
