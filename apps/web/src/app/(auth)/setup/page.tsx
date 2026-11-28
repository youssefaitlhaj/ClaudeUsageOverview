import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { SetupForm } from '@/components/auth/SetupForm';
import { getDb } from '@/db/client';
import { isSetUp } from '@/lib/password';

export const metadata: Metadata = { title: 'Set up' };

export default async function SetupPage() {
  await connection();
  if (await isSetUp(await getDb())) notFound();
  return (
    <>
      <div className="stack-sm center">
        <h1>Set up Usage Overview</h1>
        <p className="muted">Create the owner password. Only you will sign in to this app.</p>
      </div>
      <SetupForm />
    </>
  );
}
