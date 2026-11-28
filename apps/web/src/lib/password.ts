import { hash, verify } from '@node-rs/argon2';
import { and, count, eq, gt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginAttempts } from '@/db/schema';
import { getSetting, setSetting } from '@/lib/settings';

export const MIN_PASSWORD = 12;
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

export async function isSetUp(db: Db): Promise<boolean> {
  return (await getSetting(db, 'password_hash')) !== null;
}

export async function setPassword(db: Db, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  await setSetting(db, 'password_hash', await hash(password));
}

/** First-run setup; refuses once an owner password exists. */
export async function completeSetup(db: Db, password: string, timezone: string): Promise<void> {
  if (await isSetUp(db)) throw new Error('This app is already set up.');
  await setPassword(db, password);
  await setSetting(db, 'timezone', timezone);
}

export async function checkPassword(db: Db, ip: string, password: string): Promise<'ok' | 'bad' | 'locked'> {
  const since = new Date(Date.now() - WINDOW_MS);
  const [row] = await db.select({ n: count() }).from(loginAttempts).where(and(eq(loginAttempts.ip, ip), gt(loginAttempts.at, since)));
  if ((row?.n ?? 0) >= MAX_FAILURES) return 'locked';
  const stored = await getSetting(db, 'password_hash');
  if (stored && (await verify(stored, password))) {
    await db.delete(loginAttempts).where(eq(loginAttempts.ip, ip));
    return 'ok';
  }
  await db.insert(loginAttempts).values({ ip });
  return 'bad';
}
