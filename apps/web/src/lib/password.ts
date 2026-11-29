import { hash, verify } from '@node-rs/argon2';
import { and, count, eq, gt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginAttempts, settings } from '@/db/schema';
import { getSetting, setSetting } from '@/lib/settings';

export const MIN_PASSWORD = 12;
const MAX_FAILURES = 5; // per IP
const MAX_GLOBAL_FAILURES = 20; // whole account: one owner, so spreading guesses over many IPs doesn't help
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
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  const value = await hash(password);
  // One atomic insert decides the owner: a second, simultaneous setup inserts nothing and fails.
  const inserted = await db.insert(settings).values({ key: 'password_hash', value }).onConflictDoNothing({ target: settings.key }).returning();
  if (!inserted.length) throw new Error('This app is already set up.');
  await setSetting(db, 'timezone', timezone);
}

export async function checkPassword(db: Db, ip: string, password: string): Promise<'ok' | 'bad' | 'locked'> {
  // Record the attempt before checking it, so parallel guesses all count against the limit.
  const [attempt] = await db.insert(loginAttempts).values({ ip }).returning({ id: loginAttempts.id });
  const since = new Date(Date.now() - WINDOW_MS);
  const [perIp] = await db.select({ n: count() }).from(loginAttempts).where(and(eq(loginAttempts.ip, ip), gt(loginAttempts.at, since)));
  const [all] = await db.select({ n: count() }).from(loginAttempts).where(gt(loginAttempts.at, since));
  if ((perIp?.n ?? 0) > MAX_FAILURES || (all?.n ?? 0) > MAX_GLOBAL_FAILURES) {
    // A rejected attempt is never checked, so it must not keep the lock going: it expires 15 minutes after the last real failure.
    await db.delete(loginAttempts).where(eq(loginAttempts.id, attempt!.id));
    return 'locked';
  }
  const stored = await getSetting(db, 'password_hash');
  if (stored && (await verify(stored, password))) {
    await db.delete(loginAttempts); // the owner proved who they are: clear the counters
    return 'ok';
  }
  return 'bad';
}
