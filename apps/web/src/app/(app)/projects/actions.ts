'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { pageContext } from '@/lib/context';
import { mergeProjects, renameProject, setProjectHidden, unmergeProject } from '@/lib/projects';

const id = (form: FormData, key = 'id') => Number(form.get(key));

export async function renameAction(form: FormData) {
  const { db } = await pageContext();
  await renameProject(db, id(form), String(form.get('name') ?? ''));
  revalidatePath('/', 'layout');
}

export async function mergeAction(form: FormData) {
  const { db } = await pageContext();
  const target = id(form, 'target');
  await mergeProjects(db, id(form), target);
  revalidatePath('/', 'layout');
  redirect(`/projects/${target}`);
}

export async function unmergeAction(form: FormData) {
  const { db } = await pageContext();
  await unmergeProject(db, id(form));
  revalidatePath('/', 'layout');
}

export async function hideAction(form: FormData) {
  const { db } = await pageContext();
  await setProjectHidden(db, id(form), form.get('hidden') === 'true');
  revalidatePath('/', 'layout');
}
