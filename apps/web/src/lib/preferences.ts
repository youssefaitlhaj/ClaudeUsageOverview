import { verify } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { prices } from '@/db/schema';
import { setPassword } from '@/lib/password';
import { getSetting, setSetting } from '@/lib/settings';

export async function savePlan(db: Db, name: string, price: number): Promise<void> {
  if (!Number.isFinite(price) || price < 0 || price > 100_000) throw new Error('Enter a monthly price of 0 or more.');
  await setSetting(db, 'plan', { name: name.trim().slice(0, 40) || 'Custom', price });
}

export async function savePreferences(db: Db, p: { idleCutoffSeconds: number; timezone: string }): Promise<void> {
  if (!Number.isInteger(p.idleCutoffSeconds) || p.idleCutoffSeconds < 60 || p.idleCutoffSeconds > 3600) throw new Error('The idle cutoff must be between 1 and 60 minutes.');
  if (!Intl.supportedValuesOf('timeZone').includes(p.timezone) && p.timezone !== 'UTC') throw new Error(`“${p.timezone}” is not a time zone this server knows.`);
  await setSetting(db, 'idle_cutoff', p.idleCutoffSeconds);
  await setSetting(db, 'timezone', p.timezone);
}

export interface PriceInput {
  modelPattern: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
}

export async function upsertPrice(db: Db, p: PriceInput): Promise<void> {
  const modelPattern = p.modelPattern.trim();
  if (!modelPattern || modelPattern.length > 100) throw new Error('Enter a model name or prefix.');
  const values = [p.input, p.output, p.cacheRead, p.cacheWrite5m, p.cacheWrite1h];
  if (values.some((v) => !Number.isFinite(v) || v < 0)) throw new Error('Each price must be a number of 0 or more.');
  const row = { modelPattern, input: p.input, output: p.output, cacheRead: p.cacheRead, cacheWrite5m: p.cacheWrite5m, cacheWrite1h: p.cacheWrite1h };
  await db.insert(prices).values(row).onConflictDoUpdate({ target: prices.modelPattern, set: row });
}

export async function deletePrice(db: Db, modelPattern: string): Promise<void> {
  await db.delete(prices).where(eq(prices.modelPattern, modelPattern));
}

export async function changePassword(db: Db, current: string, next: string): Promise<void> {
  const stored = await getSetting(db, 'password_hash');
  if (!stored || !(await verify(stored, current))) throw new Error('The current password is incorrect.');
  await setPassword(db, next);
  await setSetting(db, 'session_epoch', (await getSetting(db, 'session_epoch')) + 1); // signs out every other device
}
