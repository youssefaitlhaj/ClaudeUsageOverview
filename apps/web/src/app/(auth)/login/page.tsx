import { count } from 'drizzle-orm';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { LoginForm } from '@/components/auth/LoginForm';
import { getDb } from '@/db/client';
import { passkeys } from '@/db/schema';
import { isSetUp } from '@/lib/password';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  await connection();
  const db = await getDb();
  if (!(await isSetUp(db))) redirect('/setup');
  const [row] = await db.select({ n: count() }).from(passkeys);
  return (
    <>
      <div className="stack-sm center">
        <h1>Usage Overview</h1>
        <p className="muted">Your Claude Code usage, synced from your Mac.</p>
      </div>
      <LoginForm hasPasskey={(row?.n ?? 0) > 0} />
    </>
  );
}
