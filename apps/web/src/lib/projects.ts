import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { projects } from '@/db/schema';

async function get(db: Db, id: number) {
  const [p] = await db.select().from(projects).where(eq(projects.id, id));
  if (!p) throw new Error('Project not found.');
  return p;
}

export async function renameProject(db: Db, id: number, name: string): Promise<void> {
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new Error('Enter a project name.');
  await get(db, id);
  await db.update(projects).set({ displayName: clean }).where(eq(projects.id, id));
}

/** Merges stay one level deep: the target must be canonical, and anything merged into the source moves to the target. */
export async function mergeProjects(db: Db, sourceId: number, targetId: number): Promise<void> {
  if (sourceId === targetId) throw new Error('A project can’t be merged into itself.');
  const target = await get(db, targetId);
  await get(db, sourceId);
  if (target.mergedIntoId != null) throw new Error('That project is already merged into another one. Pick its target instead.');
  await db.transaction(async (tx) => {
    await tx.update(projects).set({ mergedIntoId: targetId }).where(eq(projects.mergedIntoId, sourceId));
    await tx.update(projects).set({ mergedIntoId: targetId }).where(eq(projects.id, sourceId));
  });
}

export async function unmergeProject(db: Db, id: number): Promise<void> {
  await db.update(projects).set({ mergedIntoId: null }).where(eq(projects.id, id));
}

export async function setProjectHidden(db: Db, id: number, hidden: boolean): Promise<void> {
  await get(db, id);
  await db.update(projects).set({ hidden }).where(eq(projects.id, id));
}
