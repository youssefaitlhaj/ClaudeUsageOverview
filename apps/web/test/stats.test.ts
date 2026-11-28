import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { projects } from '../src/db/schema.ts';
import { ingest } from '../src/lib/ingest.ts';
import { createDeviceToken } from '../src/lib/tokens.ts';
import { parseRange } from '../src/lib/stats/range.ts';
import { getDailySeries, getModelBreakdown, getSession, getTotals, getUnpricedModels, listProjects, listSessions } from '../src/lib/stats/queries.ts';
import { makeTestDb } from './db.ts';

const M = 1_000_000;
const ev = (id: string, ts: string, model: string, t: Partial<{ input: number; output: number; cacheWrite1h: number }>, extra: Partial<{ speed: 'fast'; isSidechain: boolean }> = {}) => ({
  id, ts, model, speed: extra.speed ?? 'standard', isSidechain: extra.isSidechain ?? false,
  input: t.input ?? 0, output: t.output ?? 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: t.cacheWrite1h ?? 0,
}) as const;
const sess = (id: string, root: string, start: string, events: ReturnType<typeof ev>[]) => ({
  id, projectRoot: root, gitBranch: 'main', startedAt: start, endedAt: events.at(-1)!.ts, activeSeconds: 600, claudeSeconds: 300, events: [...events],
});

let db: Db;
const ALL = parseRange({ range: 'all' }, 'UTC', new Date('2026-11-28T15:00:00Z'));

beforeAll(async () => {
  db = await makeTestDb();
  const { id: tokenId } = await createDeviceToken(db, 'mac');
  await ingest(db, {
    machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac',
    sessions: [
      sess('sA', '/p/a', '2026-11-28T09:59:00.000Z', [
        ev('e1', '2026-11-28T10:00:00.000Z', 'claude-opus-5-5', { input: M }),
        ev('e2', '2026-11-28T10:01:00.000Z', 'claude-opus-5-5', { input: M }, { speed: 'fast' }),
        ev('e3', '2026-11-28T10:02:00.000Z', 'claude-opus-5-5', { cacheWrite1h: M }),
        ev('e4', '2026-11-28T10:03:00.000Z', 'claude-haiku-4-5-20251001', { input: M }, { isSidechain: true }),
      ]),
      sess('sB', '/p/b', '2026-11-28T11:00:00.000Z', [ev('e5', '2026-11-28T11:00:00.000Z', 'claude-sonnet-5-5', { output: 100_000 })]),
      sess('sC', '/p/c', '2026-11-28T12:00:00.000Z', [ev('e6', '2026-11-28T12:00:00.000Z', 'claude-opus-5-5', { input: M })]),
      sess('sD', '/p/d', '2026-11-27T23:00:00.000Z', [
        ev('e8', '2026-11-27T23:30:00.000Z', 'claude-opus-5-5', { input: M / 2 }),
        ev('e7', '2026-11-28T13:00:00.000Z', 'claude-future-9', { output: 1000 }),
      ]),
    ],
  }, tokenId);
  const id = async (root: string) => (await db.select().from(projects).where(eq(projects.rootPath, root)))[0]!.id;
  await db.update(projects).set({ mergedIntoId: await id('/p/a') }).where(eq(projects.rootPath, '/p/b'));
  await db.update(projects).set({ hidden: true }).where(eq(projects.rootPath, '/p/c'));
});

describe('cost on read', () => {
  it('prices each token category, fast mode and longest-prefix matches', async () => {
    const models = await getModelBreakdown(db, ALL);
    const by = Object.fromEntries(models.map((m) => [m.model, m.costUsd]));
    expect(by['claude-opus-5-5']).toBeCloseTo(4 + 8 + 8 + 2); // e1 + fast e2 + 1h write e3 + e8 (hidden e6 excluded)
    expect(by['claude-haiku-4-5-20251001']).toBeCloseTo(1);
    expect(by['claude-sonnet-5-5']).toBeCloseTo(1);
    expect(by['claude-future-9']).toBeNull();
  });

  it('counts unpriced tokens without pricing them at $0', async () => {
    const t = await getTotals(db, ALL);
    expect(t.costUsd).toBeCloseTo(24);
    expect(t.unpricedTokens).toBe(1000);
    expect(await getUnpricedModels(db)).toEqual(['claude-future-9']);
  });

  it('flags unpriced usage on projects and sessions', async () => {
    const d = (await listProjects(db, ALL)).find((p) => p.name === 'd')!;
    expect(d.unpricedTokens).toBe(1000);
    const a = (await listProjects(db, ALL)).find((p) => p.name === 'a')!;
    expect(a.unpricedTokens).toBe(0);
    const sd = (await listSessions(db, { range: ALL, limit: 10 })).rows.find((r) => r.id === 'sD')!;
    expect(sd.unpricedTokens).toBe(1000);
    expect((await getSession(db, 'sD'))!.unpricedTokens).toBe(1000);
  });

  it('reports the subagent share of cost', async () => {
    expect((await getTotals(db, ALL)).subagentCostShare).toBeCloseTo(1 / 24);
  });
});

describe('projects', () => {
  it('rolls merged projects into their target and leaves hidden ones out', async () => {
    const list = await listProjects(db, ALL);
    expect(list.map((p) => [p.name, Math.round(p.costUsd * 100) / 100]).sort()).toEqual([['a', 22], ['d', 2]]);
    const a = list.find((p) => p.name === 'a')!;
    expect(a.sessions).toBe(2);
    expect(a.activeSeconds).toBe(1200);
  });

  it('filters totals by project', async () => {
    const a = (await listProjects(db, ALL)).find((p) => p.name === 'a')!;
    expect((await getTotals(db, ALL, a.id)).costUsd).toBeCloseTo(22);
  });
});

describe('days and ranges', () => {
  it('buckets by local day and zero-fills', async () => {
    const r = parseRange({ range: '7d' }, 'Europe/Paris', new Date('2026-11-28T15:00:00Z'));
    const series = await getDailySeries(db, r, 'Europe/Paris');
    expect(series).toHaveLength(7);
    expect(series[0]!.costUsd).toBe(0);
    expect(series.at(-1)!.day).toBe('2026-11-28');
    expect(series.at(-1)!.costUsd).toBeCloseTo(24); // the 23:30Z event is 00:30 local on the 28th
    const utc = await getDailySeries(db, parseRange({ range: '7d' }, 'UTC', new Date('2026-11-28T15:00:00Z')), 'UTC');
    expect(utc.find((d) => d.day === '2026-11-27')!.costUsd).toBeCloseTo(2);
  });

  it('parses presets to local-day boundaries', () => {
    const r = parseRange({ range: '7d' }, 'UTC', new Date('2026-11-28T15:00:00Z'));
    expect(r.from!.toISOString()).toBe('2026-11-22T00:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-11-29T00:00:00.000Z');
    const cas = parseRange({ range: 'today' }, 'Europe/Paris', new Date('2026-11-28T15:00:00Z'));
    expect(cas.from!.toISOString()).toBe('2026-11-27T23:00:00.000Z');
    expect(parseRange({ range: 'bogus' }, 'UTC').key).toBe('30d');
    const custom = parseRange({ range: 'custom', from: '2026-11-01', to: '2026-11-03' }, 'UTC');
    expect([custom.from!.toISOString(), custom.to.toISOString()]).toEqual(['2026-11-01T00:00:00.000Z', '2026-11-04T00:00:00.000Z']);
  });
});

describe('sessions', () => {
  it('lists with filters and a stable cursor', async () => {
    const all = await listSessions(db, { range: ALL, limit: 10 });
    expect(all.rows.map((r) => r.id)).toEqual(['sB', 'sA', 'sD']); // started_at desc; sC hidden
    const page1 = await listSessions(db, { range: ALL, limit: 2 });
    expect(page1.rows.map((r) => r.id)).toEqual(['sB', 'sA']);
    const page2 = await listSessions(db, { range: ALL, limit: 2, cursor: page1.nextCursor! });
    expect(page2.rows.map((r) => r.id)).toEqual(['sD']);
    expect(page2.nextCursor).toBeNull();
    expect((await listSessions(db, { range: ALL, limit: 10, model: 'haiku' })).rows.map((r) => r.id)).toEqual(['sA']);
    expect((await listSessions(db, { range: ALL, limit: 10, minCostUsd: 5 })).rows.map((r) => r.id)).toEqual(['sA']);
    const d = (await listProjects(db, ALL)).find((p) => p.name === 'd')!;
    expect((await listSessions(db, { range: ALL, limit: 10, projectId: d.id })).rows.map((r) => r.id)).toEqual(['sD']);
  });

  it('returns a session with its calls', async () => {
    const s = (await getSession(db, 'sA'))!;
    expect(s.projectName).toBe('a');
    expect(s.events).toHaveLength(4);
    expect(s.costUsd).toBeCloseTo(21);
    expect(await getSession(db, 'missing')).toBeNull();
  });
});
