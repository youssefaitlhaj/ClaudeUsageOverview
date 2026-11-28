import { count, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { machines, prices, projects, sessions, usageEvents } from '../src/db/schema.ts';
import { makeTestDb } from './db.ts';

describe('database schema', () => {
  it('migrates and seeds the spec price table', async () => {
    const db = await makeTestDb();
    const rows = await db.select().from(prices);
    expect(rows).toHaveLength(13);
    const opus = rows.find((r) => r.modelPattern === 'claude-opus-5-5')!;
    expect([opus.input, opus.output, opus.cacheRead, opus.cacheWrite5m, opus.cacheWrite1h, opus.fastMultiplier]).toEqual([4, 20, 0.2, 5, 8, 2]);
  });

  it('upserting the same usage event twice keeps one row', async () => {
    const db = await makeTestDb();
    await db.insert(machines).values({ id: 'm1', name: 'mac' });
    const [p] = await db.insert(projects).values({ rootPath: '/x', displayName: 'x' }).returning();
    await db.insert(sessions).values({ id: 's1', projectId: p!.id, machineId: 'm1', startedAt: new Date(), endedAt: new Date(), activeSeconds: 1, claudeSeconds: 1 });
    const ev = { id: 'e1', sessionId: 's1', projectId: p!.id, ts: new Date(), model: 'claude-opus-5-5', speed: 'standard', isSidechain: false, input: 1, output: 1, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 };
    for (const output of [1, 9]) {
      await db.insert(usageEvents).values({ ...ev, output }).onConflictDoUpdate({ target: usageEvents.id, set: { output } });
    }
    const [{ n }] = (await db.select({ n: count() }).from(usageEvents)) as [{ n: number }];
    expect(n).toBe(1);
    const [row] = await db.select().from(usageEvents).where(eq(usageEvents.id, 'e1'));
    expect(row!.output).toBe(9);
  });
});
