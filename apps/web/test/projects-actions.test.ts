import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { ingest } from '../src/lib/ingest.ts';
import { mergeProjects, renameProject, setProjectHidden, unmergeProject } from '../src/lib/projects.ts';
import { parseRange } from '../src/lib/stats/range.ts';
import { listProjects } from '../src/lib/stats/queries.ts';
import { createDeviceToken } from '../src/lib/tokens.ts';
import { makeTestDb } from './db.ts';

const ALL = parseRange({ range: 'all' }, 'UTC');
const ts = '2026-11-28T10:00:00.000Z';
const sess = (id: string, root: string, input: number) => ({
  id, projectRoot: root, gitBranch: null, startedAt: ts, endedAt: ts, activeSeconds: 60, claudeSeconds: 30,
  events: [{ id: `e-${id}`, ts, model: 'claude-opus-5-5', speed: 'standard' as const, isSidechain: false, input, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 }],
});

let db: Db;
let ids: Record<string, number>;
beforeEach(async () => {
  db = await makeTestDb();
  const { id } = await createDeviceToken(db, 'mac');
  await ingest(db, { machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac', sessions: [sess('a', '/p/A', 1_000_000), sess('b', '/p/B', 2_000_000), sess('c', '/p/C', 3_000_000)] }, id);
  ids = Object.fromEntries((await listProjects(db, ALL)).map((p) => [p.name, p.id]));
});
const names = async () => (await listProjects(db, ALL)).map((p) => [p.name, p.costUsd]).sort();

describe('project actions', () => {
  it('merging A into B shows B with both totals', async () => {
    await mergeProjects(db, ids.A!, ids.B!);
    expect(await names()).toEqual([['B', 12], ['C', 12]]);
  });

  it('merging B into C after A into B re-points A to C', async () => {
    await mergeProjects(db, ids.A!, ids.B!);
    await mergeProjects(db, ids.B!, ids.C!);
    expect(await names()).toEqual([['C', 24]]);
  });

  it('rejects merging into itself or into a merged project', async () => {
    await expect(mergeProjects(db, ids.A!, ids.A!)).rejects.toThrow(/itself/);
    await mergeProjects(db, ids.A!, ids.B!);
    await expect(mergeProjects(db, ids.C!, ids.A!)).rejects.toThrow(/merged/);
  });

  it('hides and unhides', async () => {
    await setProjectHidden(db, ids.C!, true);
    expect((await names()).map((n) => n[0])).toEqual(['A', 'B']);
    await setProjectHidden(db, ids.C!, false);
    expect((await names()).map((n) => n[0])).toEqual(['A', 'B', 'C']);
  });

  it('unmerge restores the project', async () => {
    await mergeProjects(db, ids.A!, ids.B!);
    await unmergeProject(db, ids.A!);
    expect(await names()).toEqual([['A', 4], ['B', 8], ['C', 12]]);
  });

  it('renames, trimming and rejecting empty names', async () => {
    await renameProject(db, ids.A!, '  Alpha  ');
    expect((await names()).map((n) => n[0])).toContain('Alpha');
    await expect(renameProject(db, ids.A!, '   ')).rejects.toThrow(/name/);
  });
});
