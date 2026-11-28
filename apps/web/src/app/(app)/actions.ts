'use server';

import { revalidatePath } from 'next/cache';
import { pageContext } from '@/lib/context';
import { recordLimitHit } from '@/lib/limits';

export async function recordLimitHitAction(form: FormData): Promise<void> {
  const { db } = await pageContext();
  await recordLimitHit(db, form.get('window') === 'week' ? 'week' : '5h');
  revalidatePath('/');
}
