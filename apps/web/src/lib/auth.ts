import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getSetting } from '@/lib/settings';
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, verifySessionToken } from '@/lib/session';

const currentEpoch = async () => getSetting(await getDb(), 'session_epoch');

/** Data-access guard: every owner-only page and action calls this. */
export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) redirect('/login');
}

export async function isOwner(): Promise<boolean> {
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value, await currentEpoch());
}

export async function startSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(await currentEpoch()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'local';
}
