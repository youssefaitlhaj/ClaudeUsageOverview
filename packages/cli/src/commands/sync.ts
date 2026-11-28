import { computeSessionTimes, type IngestSession, type Mark, type ParsedSession } from '@cuo/core';
import { getIngestConfig, postSessions } from '../api.ts';
import { readConfig } from '../config.ts';
import { claudeProjectsDir } from '../paths.ts';
import { resolveProjectRoot } from '../projectRoot.ts';
import { loadGroup, scanSessions } from '../scan.ts';
import { readState, writeState } from '../state.ts';

const UNKNOWN_PROJECT = '(unknown project)';

export function buildSessions(groups: ParsedSession[], idleCutoffSeconds: number): IngestSession[] {
  const out: IngestSession[] = [];
  for (const g of groups) {
    if (!g.events.length || !g.sessionId) continue;
    const marks: Mark[] = g.marks.length ? g.marks : g.events.map((e) => ({ ts: e.ts, kind: 'assistant' }));
    const t = computeSessionTimes(marks, idleCutoffSeconds);
    out.push({
      id: g.sessionId,
      projectRoot: g.cwd ? resolveProjectRoot(g.cwd) : UNKNOWN_PROJECT,
      gitBranch: g.gitBranch,
      startedAt: t.startedAt,
      endedAt: t.endedAt,
      activeSeconds: t.activeSeconds,
      claudeSeconds: t.claudeSeconds,
      events: g.events.map(({ id, ts, model, speed, isSidechain, input, output, cacheRead, cacheWrite5m, cacheWrite1h }) => ({
        id, ts, model, speed, isSidechain, input, output, cacheRead, cacheWrite5m, cacheWrite1h,
      })),
    });
  }
  return out.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Greedy batches under maxBytes of JSON; a session bigger than the limit travels alone. */
export function batchSessions(sessions: IngestSession[], maxBytes = 2_000_000): IngestSession[][] {
  const batches: IngestSession[][] = [];
  let cur: IngestSession[] = [];
  let size = 0;
  for (const s of sessions) {
    const n = Buffer.byteLength(JSON.stringify(s));
    if (cur.length && (size + n > maxBytes || cur.length >= 500)) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(s);
    size += n;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

export interface SyncResult {
  sessions: number;
  events: number;
  skipped: number;
}

export async function runSync(opts: { full: boolean; fetch?: typeof fetch; maxBytes?: number }): Promise<SyncResult> {
  const config = await readConfig();
  if (!config) throw new Error('Not logged in. Run claude-usage login --url <your app URL> first.');
  const { idleCutoffSeconds } = await getIngestConfig(config, opts.fetch);
  const state = opts.full ? {} : await readState(config.url);
  const groups = await scanSessions(claudeProjectsDir());
  const changed = groups.filter((g) => state[g.sessionId] !== g.fingerprint);
  const fingerprints = new Map(changed.map((g) => [g.sessionId, g.fingerprint]));
  // One session at a time: only the compact numeric payload is kept, never every parsed log at once.
  const sessions: IngestSession[] = [];
  for (const g of changed) sessions.push(...buildSessions([await loadGroup(g)], idleCutoffSeconds));
  sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const saved = opts.full ? await readState(config.url) : state;

  // Sessions with no billable events still get their fingerprint recorded so they are not re-read every time.
  const sent = new Set(sessions.map((s) => s.id));
  for (const g of changed) if (!sent.has(g.sessionId)) saved[g.sessionId] = g.fingerprint;

  let totalSessions = 0;
  let totalEvents = 0;
  for (const batch of batchSessions(sessions, opts.maxBytes)) {
    const r = await postSessions(config, batch, opts.fetch);
    for (const s of batch) saved[s.id] = fingerprints.get(s.id)!;
    await writeState(config.url, saved);
    totalSessions += r.sessions;
    totalEvents += r.events;
  }
  await writeState(config.url, saved);
  return { sessions: totalSessions, events: totalEvents, skipped: groups.length - changed.length };
}
