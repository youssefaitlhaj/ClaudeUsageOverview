import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { settings } from '@/db/schema';

export interface Plan {
  name: string;
  price: number;
}

export interface SettingValues {
  idle_cutoff: number;
  plan: Plan;
  timezone: string;
  password_hash: string | null;
  session_epoch: number;
}

export const DEFAULTS: SettingValues = {
  idle_cutoff: 300,
  plan: { name: 'Pro', price: 20 },
  timezone: 'UTC',
  password_hash: null,
  session_epoch: 0,
};

export async function getSetting<K extends keyof SettingValues>(db: Db, key: K): Promise<SettingValues[K]> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row ? (row.value as SettingValues[K]) : DEFAULTS[key];
}

export async function setSetting<K extends keyof SettingValues>(db: Db, key: K, value: SettingValues[K]): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
