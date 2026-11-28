import type { Mark, ParsedEvent, ParsedSession, TokenCounts } from './types.ts';

// Shapes we read from Claude Code's JSONL logs. Everything else (message
// content, tool output, titles) is deliberately never touched.
interface RawUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
  iterations?: Array<RawUsage & { model?: string | null }>;
  speed?: string;
}

interface RawRecord {
  type?: string;
  timestamp?: string;
  sessionId?: string;
  cwd?: string | null;
  gitBranch?: string | null;
  isMeta?: boolean;
  toolUseResult?: unknown;
  requestId?: string;
  message?: { id?: string; model?: string; usage?: RawUsage };
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

function tokens(u: RawUsage): TokenCounts {
  const cc = u.cache_creation;
  return {
    input: n(u.input_tokens),
    output: n(u.output_tokens),
    cacheRead: n(u.cache_read_input_tokens),
    cacheWrite5m: cc ? n(cc.ephemeral_5m_input_tokens) : n(u.cache_creation_input_tokens),
    cacheWrite1h: cc ? n(cc.ephemeral_1h_input_tokens) : 0,
  };
}

export interface SessionParser {
  push(line: string): void;
  result(): ParsedSession;
}

/** Incremental parser: feed lines as they stream from disk, so a large log never sits in memory as text. */
export function createSessionParser(opts: { sidechain?: boolean } = {}): SessionParser {
  const isSidechain = opts.sidechain ?? false;
  const events = new Map<string, ParsedEvent>();
  const marks: Mark[] = [];
  let sessionId = '';
  let cwd: string | null = null;
  let gitBranch: string | null = null;

  function push(line: string): void {
    if (!line.trim()) return;
    let r: RawRecord;
    try {
      r = JSON.parse(line) as RawRecord;
    } catch {
      return; // truncated write (Claude Code killed mid-line)
    }
    if (!r || typeof r !== 'object') return;
    if (!sessionId && typeof r.sessionId === 'string') sessionId = r.sessionId;
    if (cwd === null && typeof r.cwd === 'string' && r.cwd) cwd = r.cwd;
    if (gitBranch === null && typeof r.gitBranch === 'string' && r.gitBranch) gitBranch = r.gitBranch;
    const ts = r.timestamp;
    if (typeof ts !== 'string') return;

    if (r.type === 'user' && !r.isMeta) marks.push({ ts, kind: r.toolUseResult !== undefined ? 'tool' : 'prompt' });
    if (r.type !== 'assistant') return;
    marks.push({ ts, kind: 'assistant' });

    const m = r.message;
    const usage = m?.usage;
    const model = m?.model;
    if (!usage || !model || model === '<synthetic>') return;
    const id = m.id ?? r.requestId;
    if (!id) return;
    const speed = usage.speed === 'fast' ? 'fast' : 'standard';
    const its = usage.iterations ?? [];
    if (its.length > 1) {
      its.forEach((it, i) => {
        events.set(`${id}:${i}`, { id: `${id}:${i}`, ts, model: it.model || model, speed, isSidechain, ...tokens(it) });
      });
    } else {
      events.set(id, { id, ts, model, speed, isSidechain, ...tokens(usage) });
    }
  }

  return { push, result: () => ({ sessionId, cwd, gitBranch, events: [...events.values()], marks }) };
}

export function parseSessionLines(lines: Iterable<string>, opts: { sidechain?: boolean } = {}): ParsedSession {
  const p = createSessionParser(opts);
  for (const line of lines) p.push(line);
  return p.result();
}

export function mergeParsed(main: ParsedSession, ...subagents: ParsedSession[]): ParsedSession {
  const events = new Map(main.events.map((e) => [e.id, e]));
  for (const s of subagents) for (const e of s.events) events.set(e.id, { ...e, isSidechain: true });
  return { ...main, events: [...events.values()] };
}
