import { count } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { sessions, settings, usageEvents } from '../src/db/schema.ts';
import { handleIngest, handleIngestConfig } from '../src/lib/ingest.ts';
import { getLastSync } from '../src/lib/stats/queries.ts';
import { createDeviceToken, revokeDeviceToken } from '../src/lib/tokens.ts';
import { makeTestDb } from './db.ts';

const MACHINE = '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11';
const ev = (id: string, ts: string) => ({ id, ts, model: 'claude-opus-5-5', speed: 'standard', isSidechain: false, input: 10, output: 5, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 });
const session = (events = [ev('m1', '2026-11-28T10:00:05.000Z')]) => ({
  id: 's1', projectRoot: '/Users/me/proj', gitBranch: 'main', startedAt: '2026-11-28T10:00:00.000Z', endedAt: events.at(-1)!.ts, activeSeconds: 5, claudeSeconds: 5, events,
});
const payload = (s = session()) => ({ machineId: MACHINE, machineName: 'mac', sessions: [s] });
const post = (token: string | null, body: unknown) =>
  new Request('http://x/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const n = async (db: Db, t: typeof usageEvents | typeof sessions) => ((await db.select({ n: count() }).from(t)) as [{ n: number }])[0].n;

let db: Db;
let token: string;
beforeEach(async () => {
  db = await makeTestDb();
  token = (await createDeviceToken(db, 'mac')).token;
});

describe('POST /api/ingest', () => {
  it('rejects a missing, invalid or revoked token', async () => {
    expect((await handleIngest(db, post(null, payload()))).status).toBe(401);
    expect((await handleIngest(db, post('cuo_wrong', payload()))).status).toBe(401);
    const t2 = await createDeviceToken(db, 'other');
    await revokeDeviceToken(db, t2.id);
    expect((await handleIngest(db, post(t2.token, payload()))).status).toBe(401);
  });

  it('stores a valid payload and is idempotent', async () => {
    const r = await handleIngest(db, post(token, payload()));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sessions: 1, events: 1 });
    await handleIngest(db, post(token, payload()));
    expect(await n(db, usageEvents)).toBe(1);
    expect(await n(db, sessions)).toBe(1);
  });

  it('updates a session that grew', async () => {
    await handleIngest(db, post(token, payload()));
    const grown = session([ev('m1', '2026-11-28T10:00:05.000Z'), ev('m2', '2026-11-28T10:01:00.000Z')]);
    await handleIngest(db, post(token, payload(grown)));
    expect(await n(db, usageEvents)).toBe(2);
    const [s] = await db.select().from(sessions);
    expect(s!.endedAt.toISOString()).toBe('2026-11-28T10:01:00.000Z');
  });

  it('rejects content and malformed bodies with 400', async () => {
    const bad = payload(session([{ ...ev('m1', '2026-11-28T10:00:05.000Z'), content: 'SECRET' } as never]));
    expect((await handleIngest(db, post(token, bad))).status).toBe(400);
    const notJson = new Request('http://x/api/ingest', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{' });
    expect((await handleIngest(db, notJson)).status).toBe(400);
  });

  it('rejects bodies over 2 MB with 413', async () => {
    const big = new Request('http://x/api/ingest', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: 'x'.repeat(2_000_001) });
    expect((await handleIngest(db, big)).status).toBe(413);
  });

  it('rejects a token already bound to another machine', async () => {
    await handleIngest(db, post(token, payload()));
    const other = { ...payload(), machineId: '0f8b1d2e-3c4a-4b5c-8d6e-7f8091a2b3c4' };
    expect((await handleIngest(db, post(token, other))).status).toBe(403);
  });
});

describe('sync edge cases', () => {
  it('accepts a batch where two sessions carry the same message id', async () => {
    const a = session([ev('dup', '2026-11-28T10:00:05.000Z')]);
    const b = { ...session([ev('dup', '2026-11-28T10:00:05.000Z')]), id: 's2' };
    const r = await handleIngest(db, post(token, { ...payload(), sessions: [a, b] }));
    expect(r.status).toBe(200);
    expect(await n(db, usageEvents)).toBe(1);
  });

  it('a sync with nothing new still refreshes last-synced time', async () => {
    expect(await getLastSync(db)).toBeNull();
    const get = new Request('http://x/api/ingest/config', { headers: { authorization: `Bearer ${token}` } });
    await handleIngestConfig(db, get);
    const at = await getLastSync(db);
    expect(at).not.toBeNull();
    expect(Date.now() - at!.getTime()).toBeLessThan(10_000);
  });
});

describe('GET /api/ingest/config', () => {
  it('requires a token and returns the idle cutoff', async () => {
    const get = (t: string | null) => new Request('http://x/api/ingest/config', { headers: t ? { authorization: `Bearer ${t}` } : {} });
    expect((await handleIngestConfig(db, get(null))).status).toBe(401);
    expect(await (await handleIngestConfig(db, get(token))).json()).toEqual({ idleCutoffSeconds: 300 });
    await db.insert(settings).values({ key: 'idle_cutoff', value: 600 });
    expect(await (await handleIngestConfig(db, get(token))).json()).toEqual({ idleCutoffSeconds: 600 });
  });
});
