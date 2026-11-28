import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { ingest } from '../src/lib/ingest.ts';
import { checkPassword, setPassword } from '../src/lib/password.ts';
import { changePassword, deletePrice, savePlan, savePreferences, upsertPrice } from '../src/lib/preferences.ts';
import { getSetting } from '../src/lib/settings.ts';
import { parseRange } from '../src/lib/stats/range.ts';
import { getTotals, getUnpricedModels } from '../src/lib/stats/queries.ts';
import { createDeviceToken, revokeDeviceToken, verifyBearer } from '../src/lib/tokens.ts';
import { makeTestDb } from './db.ts';

let db: Db;
beforeEach(async () => {
  db = await makeTestDb();
});

describe('preferences', () => {
  it('saves valid preferences and rejects bad ones', async () => {
    await savePreferences(db, { idleCutoffSeconds: 600, timezone: 'Europe/Paris' });
    expect(await getSetting(db, 'idle_cutoff')).toBe(600);
    expect(await getSetting(db, 'timezone')).toBe('Europe/Paris');
    await expect(savePreferences(db, { idleCutoffSeconds: 600, timezone: 'Mars/Olympus' })).rejects.toThrow(/time zone/);
    await expect(savePreferences(db, { idleCutoffSeconds: 30, timezone: 'UTC' })).rejects.toThrow(/cutoff/);
    await expect(savePreferences(db, { idleCutoffSeconds: 7200, timezone: 'UTC' })).rejects.toThrow(/cutoff/);
  });

  it('saves the plan', async () => {
    await savePlan(db, 'Max 5x', 100);
    expect(await getSetting(db, 'plan')).toEqual({ name: 'Max 5x', price: 100 });
    await expect(savePlan(db, 'Pro', -1)).rejects.toThrow(/price/);
  });
});

describe('prices', () => {
  it('adding a price for an unpriced model prices its history', async () => {
    const { id } = await createDeviceToken(db, 'mac');
    const ts = '2026-11-28T10:00:00.000Z';
    await ingest(db, { machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac', sessions: [{
      id: 's', projectRoot: '/p', gitBranch: null, startedAt: ts, endedAt: ts, activeSeconds: 0, claudeSeconds: 0,
      events: [{ id: 'e', ts, model: 'claude-future-9', speed: 'standard', isSidechain: false, input: 0, output: 1_000_000, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 }],
    }] }, id);
    expect(await getUnpricedModels(db)).toEqual(['claude-future-9']);
    await upsertPrice(db, { modelPattern: 'claude-future-9', input: 1, output: 7, cacheRead: 0.1, cacheWrite5m: 1.25, cacheWrite1h: 2 });
    expect(await getUnpricedModels(db)).toEqual([]);
    expect((await getTotals(db, parseRange({ range: 'all' }, 'UTC'))).costUsd).toBeCloseTo(7);
    await deletePrice(db, 'claude-future-9');
    expect(await getUnpricedModels(db)).toEqual(['claude-future-9']);
  });

  it('rejects invalid prices', async () => {
    await expect(upsertPrice(db, { modelPattern: ' ', input: 1, output: 1, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 })).rejects.toThrow(/model/);
    await expect(upsertPrice(db, { modelPattern: 'claude-x', input: -1, output: 1, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 })).rejects.toThrow(/price/);
  });
});

describe('devices and password', () => {
  it('a revoked device token stops working', async () => {
    const t = await createDeviceToken(db, 'mac');
    expect(await verifyBearer(db, `Bearer ${t.token}`)).not.toBeNull();
    await revokeDeviceToken(db, t.id);
    expect(await verifyBearer(db, `Bearer ${t.token}`)).toBeNull();
  });

  it('changing the password needs the current one', async () => {
    await setPassword(db, 'correct horse battery');
    await expect(changePassword(db, 'wrong password!!', 'a brand new password')).rejects.toThrow(/current/);
    await changePassword(db, 'correct horse battery', 'a brand new password');
    expect(await checkPassword(db, 'x', 'a brand new password')).toBe('ok');
  });
});
