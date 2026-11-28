import { describe, expect, it } from 'vitest';
import { limitCalibrations } from '../src/db/schema.ts';
import { ingest } from '../src/lib/ingest.ts';
import { recordLimitHit } from '../src/lib/limits.ts';
import { createDeviceToken } from '../src/lib/tokens.ts';
import { makeTestDb } from './db.ts';

describe('recordLimitHit', () => {
  it('stores the current window tokens and cost', async () => {
    const db = await makeTestDb();
    const { id } = await createDeviceToken(db, 'mac');
    const now = new Date();
    const ts = new Date(now.getTime() - 10 * 60_000).toISOString();
    await ingest(db, { machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac', sessions: [{
      id: 's1', projectRoot: '/p', gitBranch: null, startedAt: ts, endedAt: ts, activeSeconds: 0, claudeSeconds: 0,
      events: [{ id: 'e1', ts, model: 'claude-opus-5-5', speed: 'standard', isSidechain: false, input: 1_000_000, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 }],
    }] }, id);
    expect(await recordLimitHit(db, '5h', now)).toBe(true);
    const [c] = await db.select().from(limitCalibrations);
    expect(c).toMatchObject({ window: '5h', tokensInWindow: 1_000_000, costInWindow: 4 });
  });

  it('refuses when there is no active 5-hour window', async () => {
    const db = await makeTestDb();
    expect(await recordLimitHit(db, '5h', new Date())).toBe(false);
    expect(await db.select().from(limitCalibrations)).toHaveLength(0);
  });
});
