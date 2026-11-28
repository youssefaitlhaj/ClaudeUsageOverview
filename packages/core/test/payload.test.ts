import { describe, expect, it } from 'vitest';
import { IngestConfigSchema, IngestPayloadSchema } from '../src/payload.ts';

const event = { id: 'msg_A', ts: '2026-11-28T10:00:00.000Z', model: 'claude-opus-5-5', speed: 'standard', isSidechain: false, input: 1, output: 2, cacheRead: 3, cacheWrite5m: 4, cacheWrite1h: 5 };
const session = { id: 's1', projectRoot: '/Users/me/proj', gitBranch: 'main', startedAt: '2026-11-28T10:00:00.000Z', endedAt: '2026-11-28T10:30:00.000Z', activeSeconds: 600, claudeSeconds: 300, events: [event] };
const payload = { machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac', sessions: [session] };

describe('IngestPayloadSchema', () => {
  it('accepts a valid payload', () => {
    expect(IngestPayloadSchema.parse(payload)).toEqual(payload);
  });
  it('rejects negative token counts', () => {
    const bad = { ...payload, sessions: [{ ...session, events: [{ ...event, input: -1 }] }] };
    expect(IngestPayloadSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects unknown keys', () => {
    expect(IngestPayloadSchema.safeParse({ ...payload, extra: 1 }).success).toBe(false);
  });
  it('rejects non-ISO timestamps', () => {
    const bad = { ...payload, sessions: [{ ...session, startedAt: 'yesterday' }] };
    expect(IngestPayloadSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects an event carrying content', () => {
    const bad = { ...payload, sessions: [{ ...session, events: [{ ...event, content: 'SECRET' }] }] };
    expect(IngestPayloadSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects empty and oversized session lists', () => {
    expect(IngestPayloadSchema.safeParse({ ...payload, sessions: [] }).success).toBe(false);
    expect(IngestPayloadSchema.safeParse({ ...payload, sessions: Array(501).fill(session) }).success).toBe(false);
  });
});

describe('IngestConfigSchema', () => {
  it('parses idle cutoff', () => {
    expect(IngestConfigSchema.parse({ idleCutoffSeconds: 300 })).toEqual({ idleCutoffSeconds: 300 });
  });
});
