import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { writeConfig } from '../src/config.ts';
import { runSync } from '../src/commands/sync.ts';

const line = (o: object) => JSON.stringify(o) + '\n';
function session(dir: string, id: string, minute: number) {
  const ts = (s: number) => new Date(Date.UTC(2026, 10, 28, 10, minute, s)).toISOString();
  writeFileSync(join(dir, `${id}.jsonl`),
    line({ type: 'user', timestamp: ts(0), sessionId: id, cwd: '/nonexistent/proj', message: { content: 'SECRET_PROMPT_TEXT' } }) +
    line({ type: 'assistant', timestamp: ts(20), sessionId: id, message: { id: `m-${id}`, model: 'claude-opus-5-5', content: [{ type: 'text', text: 'SECRET_PROMPT_TEXT' }], usage: { input_tokens: 10, output_tokens: 5 } } }));
}

interface Call { method: string; url: string; body: string | null }
function mockFetch(opts: { failPostNumber?: number } = {}) {
  const calls: Call[] = [];
  let posts = 0;
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: (init?.body as string) ?? null });
    if (url.endsWith('/api/ingest/config')) return Response.json({ idleCutoffSeconds: 300 });
    posts++;
    if (posts === opts.failPostNumber) return new Response('boom', { status: 500 });
    const body = JSON.parse(init!.body as string);
    return Response.json({ sessions: body.sessions.length, events: body.sessions.reduce((n: number, s: { events: unknown[] }) => n + s.events.length, 0) });
  }) as typeof globalThis.fetch;
  const posted = () => calls.filter((c) => c.method === 'POST').flatMap((c) => JSON.parse(c.body!).sessions.map((s: { id: string }) => s.id)).sort();
  return { fetch, calls, posted };
}

beforeEach(async () => {
  const root = mkdtempSync(join(tmpdir(), 'cuo-sync-'));
  const projects = join(root, 'projects');
  mkdirSync(join(projects, 'p'), { recursive: true });
  session(join(projects, 'p'), 's1', 0);
  session(join(projects, 'p'), 's2', 5);
  session(join(projects, 'p'), 's3', 10);
  process.env.CLAUDE_USAGE_PROJECTS_DIR = projects;
  process.env.CLAUDE_USAGE_CONFIG_DIR = join(root, 'config');
  await writeConfig({ url: 'https://usage.test', token: 'cuo_t', machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac' });
});

describe('runSync', () => {
  it('first sync posts all sessions; second sync posts nothing', async () => {
    const a = mockFetch();
    const r = await runSync({ full: false, fetch: a.fetch });
    expect(r).toEqual({ sessions: 3, events: 3, skipped: 0 });
    expect(a.posted()).toEqual(['s1', 's2', 's3']);
    const auth = a.calls.find((c) => c.method === 'POST');
    expect(auth).toBeDefined();
    const b = mockFetch();
    const r2 = await runSync({ full: false, fetch: b.fetch });
    expect(r2).toEqual({ sessions: 0, events: 0, skipped: 3 });
    expect(b.posted()).toEqual([]);
  });

  it('resumes after an interrupted sync', async () => {
    const a = mockFetch({ failPostNumber: 2 });
    await expect(runSync({ full: false, fetch: a.fetch, maxBytes: 1 })).rejects.toThrow(/500/);
    expect(a.posted()).toEqual(['s1', 's2']);
    const b = mockFetch();
    await runSync({ full: false, fetch: b.fetch, maxBytes: 1 });
    expect(b.posted()).toEqual(['s2', 's3']);
  });

  it('--full resends everything', async () => {
    await runSync({ full: false, fetch: mockFetch().fetch });
    const b = mockFetch();
    await runSync({ full: true, fetch: b.fetch });
    expect(b.posted()).toEqual(['s1', 's2', 's3']);
  });

  it('payload contains no content', async () => {
    const a = mockFetch();
    await runSync({ full: false, fetch: a.fetch });
    for (const c of a.calls) expect(c.body ?? '').not.toContain('SECRET_PROMPT_TEXT');
  });

  it('computes session aggregates', async () => {
    const a = mockFetch();
    await runSync({ full: false, fetch: a.fetch });
    const s = JSON.parse(a.calls.find((c) => c.method === 'POST')!.body!).sessions[0];
    expect(s).toMatchObject({ projectRoot: '/nonexistent/proj', activeSeconds: 20, claudeSeconds: 20 });
  });

  it('logging in to a different server resends everything', async () => {
    await runSync({ full: false, fetch: mockFetch().fetch });
    await writeConfig({ url: 'https://other.test', token: 'cuo_t2', machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11', machineName: 'mac' });
    const b = mockFetch();
    await runSync({ full: false, fetch: b.fetch });
    expect(b.posted()).toEqual(['s1', 's2', 's3']);
  });

  it('fails clearly when not logged in', async () => {
    process.env.CLAUDE_USAGE_CONFIG_DIR = join(tmpdir(), 'cuo-empty-' + Date.now());
    await expect(runSync({ full: false, fetch: mockFetch().fetch })).rejects.toThrow(/claude-usage login/);
  });
});
