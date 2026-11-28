'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { clientIp, endSession, startSession } from '@/lib/auth';
import { checkPassword, completeSetup } from '@/lib/password';

export interface FormState {
  error?: string;
}

export async function setupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('confirm') ?? '')) return { error: 'The passwords don’t match.' };
  const tz = String(form.get('timezone') ?? 'UTC');
  try {
    await completeSetup(await getDb(), password, Intl.supportedValuesOf('timeZone').includes(tz) ? tz : 'UTC');
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Setup failed.' };
  }
  await startSession();
  redirect('/settings?welcome=1');
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const result = await checkPassword(await getDb(), await clientIp(), String(form.get('password') ?? ''));
  if (result === 'locked') return { error: 'Too many attempts. Wait 15 minutes and try again.' };
  if (result === 'bad') return { error: 'That password is incorrect.' };
  await startSession();
  redirect('/');
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect('/login');
}
