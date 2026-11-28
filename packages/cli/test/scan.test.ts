import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGroup, scanSessions } from '../src/scan.ts';

const line = (o: object) => JSON.stringify(o) + '\n';
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'cuo-scan-'));
  mkdirSync(join(root, 'projA', 's1', 'subagents'), { recursive: true });
  mkdirSync(join(root, 'projB'));
  writeFileSync(join(root, 'projA', 's1.jsonl'),
    line({ type: 'user', timestamp: '2026-11-28T10:00:00Z', sessionId: 's1', cwd: '/x' }) +
    line({ type: 'assistant', timestamp: '2026-11-28T10:00:05Z', sessionId: 's1', message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 1 } } }));
  writeFileSync(join(root, 'projA', 's1', 'subagents', 'agent-a.jsonl'),
    line({ type: 'assistant', timestamp: '2026-11-28T10:00:03Z', sessionId: 's1', message: { id: 'm2', model: 'claude-haiku-5-5', usage: { input_tokens: 2 } } }));
  writeFileSync(join(root, 'projB', 's2.jsonl'), line({ type: 'user', timestamp: '2026-11-28T11:00:00Z', sessionId: 's2' }));
  return root;
}

describe('scanSessions', () => {
  it('groups main files with their subagent logs', async () => {
    const root = fixture();
    const groups = (await scanSessions(root)).sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    expect(groups.map((g) => g.sessionId)).toEqual(['s1', 's2']);
    expect(groups[0]!.subagentPaths).toEqual([join(root, 'projA', 's1', 'subagents', 'agent-a.jsonl')]);
    expect(groups[1]!.subagentPaths).toEqual([]);
  });

  it('changes the fingerprint when a file changes', async () => {
    const root = fixture();
    const before = (await scanSessions(root)).find((g) => g.sessionId === 's1')!.fingerprint;
    const sub = join(root, 'projA', 's1', 'subagents', 'agent-a.jsonl');
    utimesSync(sub, new Date(), new Date(Date.now() + 60_000));
    const after = (await scanSessions(root)).find((g) => g.sessionId === 's1')!.fingerprint;
    expect(after).not.toBe(before);
  });

  it('returns [] for a missing root', async () => {
    expect(await scanSessions(join(tmpdir(), 'cuo-does-not-exist-' + Date.now()))).toEqual([]);
  });
});

describe('loadGroup', () => {
  it('parses main + subagents into one session', async () => {
    const root = fixture();
    const g = (await scanSessions(root)).find((x) => x.sessionId === 's1')!;
    const s = await loadGroup(g);
    expect(s.sessionId).toBe('s1');
    expect(s.cwd).toBe('/x');
    expect(s.events.map((e) => [e.id, e.isSidechain]).sort()).toEqual([['m1', false], ['m2', true]]);
    expect(s.marks).toHaveLength(2);
  });
});
