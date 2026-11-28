import type { TokenCounts } from '@cuo/core';
import { computeStreaks, currentFiveHourWindow, weeklyWindow, type WindowStatus } from '@cuo/core';
import { desc, max, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { apiTokens, limitCalibrations } from '@/db/schema';
import { BASE, forProject, inRange, rows } from './cost';
import type { DateRange } from './range';
import { addDays, daysBetween, localDay } from './tz';

const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

export interface Totals {
  costUsd: number;
  unpricedTokens: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  activeSeconds: number;
  claudeSeconds: number;
  sessions: number;
  subagentCostShare: number;
}

export async function getTotals(db: Db, range: DateRange, projectId?: number): Promise<Totals> {
  const [e] = await rows<Record<string, unknown>>(db, sql`WITH ${BASE}
    SELECT COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(tokens) FILTER (WHERE cost IS NULL), 0) AS unpriced,
           COALESCE(SUM(input), 0) AS input, COALESCE(SUM(output), 0) AS output, COALESCE(SUM(cache_read), 0) AS cache_read,
           COALESCE(SUM(cache_write), 0) AS cache_write, COALESCE(SUM(cost) FILTER (WHERE is_sidechain), 0) AS side
    FROM pe WHERE ${inRange(sql`ts`, range)} AND ${forProject(sql`cpid`, projectId)}`);
  const [s] = await rows<Record<string, unknown>>(db, sql`WITH ${BASE}
    SELECT COALESCE(SUM(active_seconds), 0) AS active, COALESCE(SUM(claude_seconds), 0) AS claude, COUNT(*)::int AS n
    FROM ps WHERE ${inRange(sql`started_at`, range)} AND ${forProject(sql`cpid`, projectId)}`);
  const cost = num(e!.cost);
  const tokens = { input: num(e!.input), output: num(e!.output), cacheRead: num(e!.cache_read), cacheWrite: num(e!.cache_write), total: 0 };
  tokens.total = tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite;
  return {
    costUsd: cost,
    unpricedTokens: num(e!.unpriced),
    tokens,
    activeSeconds: num(s!.active),
    claudeSeconds: num(s!.claude),
    sessions: num(s!.n),
    subagentCostShare: cost > 0 ? num(e!.side) / cost : 0,
  };
}

export interface DayPoint {
  day: string;
  costUsd: number;
  tokens: number;
}

export async function getDailySeries(db: Db, range: DateRange, tz: string, projectId?: number): Promise<DayPoint[]> {
  const data = await rows<{ day: string; cost: unknown; tokens: unknown }>(db, sql`WITH ${BASE}
    SELECT to_char((ts AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, COALESCE(SUM(cost), 0) AS cost, SUM(tokens) AS tokens
    FROM pe WHERE ${inRange(sql`ts`, range)} AND ${forProject(sql`cpid`, projectId)}
    GROUP BY 1 ORDER BY 1`);
  const lastDay = localDay(new Date(range.to.getTime() - 1), tz);
  const firstDay = range.from ? localDay(range.from, tz) : (data[0]?.day ?? lastDay);
  const byDay = new Map(data.map((d) => [d.day, d]));
  return daysBetween(firstDay, lastDay).map((day) => ({ day, costUsd: num(byDay.get(day)?.cost), tokens: num(byDay.get(day)?.tokens) }));
}

export async function getModelBreakdown(db: Db, range: DateRange, projectId?: number): Promise<Array<{ model: string; costUsd: number | null; tokens: number }>> {
  const data = await rows<{ model: string; cost: unknown; tokens: unknown }>(db, sql`WITH ${BASE}
    SELECT model, SUM(cost) AS cost, SUM(tokens) AS tokens
    FROM pe WHERE ${inRange(sql`ts`, range)} AND ${forProject(sql`cpid`, projectId)}
    GROUP BY model ORDER BY SUM(cost) DESC NULLS LAST`);
  return data.map((d) => ({ model: d.model, costUsd: numOrNull(d.cost), tokens: num(d.tokens) }));
}

export interface ProjectRow {
  id: number;
  name: string;
  costUsd: number;
  unpricedTokens: number;
  tokens: number;
  activeSeconds: number;
  sessions: number;
  lastActive: string | null;
}

export async function listProjects(db: Db, range: DateRange): Promise<ProjectRow[]> {
  const data = await rows<Record<string, unknown>>(db, sql`WITH ${BASE},
    ev AS (SELECT cpid, COALESCE(SUM(cost) FILTER (WHERE ${inRange(sql`ts`, range)}), 0) AS cost,
                  COALESCE(SUM(tokens) FILTER (WHERE ${inRange(sql`ts`, range)}), 0) AS tokens,
                  COALESCE(SUM(tokens) FILTER (WHERE cost IS NULL AND ${inRange(sql`ts`, range)}), 0) AS unpriced, MAX(ts) AS last
           FROM pe GROUP BY cpid),
    se AS (SELECT cpid, COALESCE(SUM(active_seconds), 0) AS active, COUNT(*)::int AS n
           FROM ps WHERE ${inRange(sql`started_at`, range)} GROUP BY cpid)
    SELECT p.id, p.display_name AS name, ev.cost, ev.tokens, ev.unpriced, ev.last, COALESCE(se.active, 0) AS active, COALESCE(se.n, 0) AS n
    FROM ev JOIN projects p ON p.id = ev.cpid LEFT JOIN se ON se.cpid = ev.cpid
    ORDER BY ev.cost DESC, p.display_name`);
  return data.map((d) => ({
    id: num(d.id),
    name: String(d.name),
    costUsd: num(d.cost),
    unpricedTokens: num(d.unpriced),
    tokens: num(d.tokens),
    activeSeconds: num(d.active),
    sessions: num(d.n),
    lastActive: d.last ? new Date(d.last as string).toISOString() : null,
  }));
}

export interface ProjectInfo {
  id: number;
  name: string;
  rootPaths: string[];
  hidden: boolean;
  mergedIntoId: number | null;
}

export async function getProject(db: Db, id: number): Promise<ProjectInfo | null> {
  const data = await rows<Record<string, unknown>>(db, sql`
    SELECT p.id, p.display_name AS name, p.hidden, p.merged_into_id,
           ARRAY(SELECT m.root_path FROM projects m WHERE m.id = p.id OR m.merged_into_id = p.id ORDER BY m.id) AS roots
    FROM projects p WHERE p.id = ${id}`);
  const p = data[0];
  if (!p) return null;
  return { id: num(p.id), name: String(p.name), rootPaths: p.roots as string[], hidden: Boolean(p.hidden), mergedIntoId: p.merged_into_id == null ? null : num(p.merged_into_id) };
}

export interface SessionRow {
  id: string;
  projectId: number;
  projectName: string;
  startedAt: string;
  endedAt: string;
  activeSeconds: number;
  claudeSeconds: number;
  costUsd: number;
  unpricedTokens: number;
  tokens: number;
  models: string[];
}

export interface SessionFilters {
  range: DateRange;
  projectId?: number;
  model?: string;
  minCostUsd?: number;
  limit: number;
  cursor?: string;
}

export async function listSessions(db: Db, f: SessionFilters): Promise<{ rows: SessionRow[]; nextCursor: string | null }> {
  const [cAt, cId] = f.cursor ? f.cursor.split('|') : [];
  const cursor = cAt && cId ? sql`(ps.started_at, ps.id) < (${cAt}::timestamptz, ${cId})` : sql`TRUE`;
  const model = f.model ? sql`EXISTS (SELECT 1 FROM pe x WHERE x.session_id = ps.id AND x.model ILIKE ${'%' + f.model + '%'})` : sql`TRUE`;
  const data = await rows<Record<string, unknown>>(db, sql`WITH ${BASE},
    agg AS (SELECT session_id, COALESCE(SUM(cost), 0) AS cost, SUM(tokens) AS tokens, COALESCE(SUM(tokens) FILTER (WHERE cost IS NULL), 0) AS unpriced, ARRAY_AGG(DISTINCT model ORDER BY model) AS models FROM pe GROUP BY session_id)
    SELECT ps.id, ps.cpid, ps.project_name, ps.started_at, ps.ended_at, ps.active_seconds, ps.claude_seconds,
           COALESCE(agg.cost, 0) AS cost, COALESCE(agg.tokens, 0) AS tokens, COALESCE(agg.unpriced, 0) AS unpriced, COALESCE(agg.models, '{}') AS models
    FROM ps LEFT JOIN agg ON agg.session_id = ps.id
    WHERE ${inRange(sql`ps.started_at`, f.range)} AND ${forProject(sql`ps.cpid`, f.projectId)} AND ${model}
      AND COALESCE(agg.cost, 0) >= ${f.minCostUsd ?? 0} AND ${cursor}
    ORDER BY ps.started_at DESC, ps.id DESC
    LIMIT ${f.limit + 1}`);
  const mapped = data.map(toSessionRow);
  const more = mapped.length > f.limit;
  const page = mapped.slice(0, f.limit);
  const last = page.at(-1);
  return { rows: page, nextCursor: more && last ? `${last.startedAt}|${last.id}` : null };
}

function toSessionRow(d: Record<string, unknown>): SessionRow {
  return {
    id: String(d.id),
    projectId: num(d.cpid),
    projectName: String(d.project_name),
    startedAt: new Date(d.started_at as string).toISOString(),
    endedAt: new Date(d.ended_at as string).toISOString(),
    activeSeconds: num(d.active_seconds),
    claudeSeconds: num(d.claude_seconds),
    costUsd: num(d.cost),
    unpricedTokens: num(d.unpriced),
    tokens: num(d.tokens),
    models: (d.models as string[]) ?? [],
  };
}

export interface SessionDetail extends SessionRow {
  gitBranch: string | null;
  tokenSplit: TokenCounts;
  subagentCostUsd: number;
  events: Array<{ ts: string; model: string; costUsd: number | null; tokens: number; isSidechain: boolean }>;
}

export async function getSession(db: Db, id: string): Promise<SessionDetail | null> {
  const [s] = await rows<Record<string, unknown>>(db, sql`WITH ${BASE}
    SELECT ps.*, COALESCE((SELECT SUM(cost) FROM pe WHERE session_id = ps.id), 0) AS cost,
           COALESCE((SELECT SUM(tokens) FROM pe WHERE session_id = ps.id), 0) AS tokens,
           COALESCE((SELECT SUM(tokens) FROM pe WHERE session_id = ps.id AND cost IS NULL), 0) AS unpriced,
           COALESCE((SELECT ARRAY_AGG(DISTINCT model ORDER BY model) FROM pe WHERE session_id = ps.id), '{}') AS models
    FROM ps WHERE ps.id = ${id}`);
  if (!s) return null;
  const events = await rows<Record<string, unknown>>(db, sql`WITH ${BASE}
    SELECT ts, model, cost, tokens, is_sidechain, input, output, cache_read, cache_write FROM pe WHERE session_id = ${id} ORDER BY ts`);
  const split = { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 };
  let side = 0;
  for (const e of events) {
    split.input += num(e.input);
    split.output += num(e.output);
    split.cacheRead += num(e.cache_read);
    split.cacheWrite5m += num(e.cache_write);
    if (e.is_sidechain) side += num(e.cost);
  }
  return {
    ...toSessionRow(s),
    gitBranch: (s.git_branch as string | null) ?? null,
    tokenSplit: split,
    subagentCostUsd: side,
    events: events.map((e) => ({ ts: new Date(e.ts as string).toISOString(), model: String(e.model), costUsd: numOrNull(e.cost), tokens: num(e.tokens), isSidechain: Boolean(e.is_sidechain) })),
  };
}

export interface Activity {
  days: DayPoint[];
  hourWeekday: number[][];
  streaks: { current: number; longest: number };
  activeDays: number;
}

export async function getActivity(db: Db, tz: string, now = new Date()): Promise<Activity> {
  const today = localDay(now, tz);
  const first = addDays(today, -364);
  const perDay = await rows<{ day: string; cost: unknown; tokens: unknown }>(db, sql`WITH ${BASE}
    SELECT to_char((ts AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, COALESCE(SUM(cost), 0) AS cost, SUM(tokens) AS tokens
    FROM pe GROUP BY 1`);
  const grid = await rows<{ dow: unknown; hour: unknown; tokens: unknown }>(db, sql`WITH ${BASE}
    SELECT EXTRACT(ISODOW FROM ts AT TIME ZONE ${tz})::int - 1 AS dow, EXTRACT(HOUR FROM ts AT TIME ZONE ${tz})::int AS hour, SUM(tokens) AS tokens
    FROM pe GROUP BY 1, 2`);
  const byDay = new Map(perDay.map((d) => [d.day, d]));
  const hourWeekday = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const g of grid) hourWeekday[num(g.dow)]![num(g.hour)] = num(g.tokens);
  return {
    days: daysBetween(first, today).map((day) => ({ day, costUsd: num(byDay.get(day)?.cost), tokens: num(byDay.get(day)?.tokens) })),
    hourWeekday,
    streaks: computeStreaks([...byDay.keys()], today),
    activeDays: byDay.size,
  };
}

export interface LimitStatus {
  fiveHour: WindowStatus | null;
  weekly: WindowStatus;
}

/** Counts every project, hidden or not: Claude's limits do. */
export async function getLimitStatus(db: Db, now = new Date()): Promise<LimitStatus> {
  const since = new Date(now.getTime() - 7 * 86_400_000 - 5 * 3_600_000);
  const events = await rows<{ ts: string; tokens: unknown; cost: unknown }>(db, sql`
    WITH mp AS (
      SELECT DISTINCT ON (m.model) m.model, p.*
      FROM (SELECT DISTINCT model FROM usage_events) m JOIN prices p ON starts_with(m.model, p.model_pattern)
      ORDER BY m.model, length(p.model_pattern) DESC)
    SELECT e.ts, (e.input + e.output + e.cache_read + e.cache_write_5m + e.cache_write_1h)::float8 AS tokens,
           COALESCE((e.input * mp.input + e.output * mp.output + e.cache_read * mp.cache_read + e.cache_write_5m * mp.cache_write_5m + e.cache_write_1h * mp.cache_write_1h) / 1e6
             * CASE WHEN e.speed = 'fast' THEN mp.fast_multiplier ELSE 1 END, 0) AS cost
    FROM usage_events e LEFT JOIN mp ON mp.model = e.model
    WHERE e.ts >= ${since.toISOString()}::timestamptz ORDER BY e.ts`);
  const win = events.map((e) => ({ ts: new Date(e.ts), tokens: num(e.tokens), costUsd: num(e.cost) }));
  const cals = await db.select().from(limitCalibrations).orderBy(desc(limitCalibrations.hitAt));
  const of = (w: string) => cals.filter((c) => c.window === w).map((c) => c.tokensInWindow);
  return { fiveHour: currentFiveHourWindow(win, now, of('5h')), weekly: weeklyWindow(win, now, of('week')) };
}

export async function getUnpricedModels(db: Db): Promise<string[]> {
  const data = await rows<{ model: string }>(db, sql`
    SELECT DISTINCT e.model FROM usage_events e
    WHERE NOT EXISTS (SELECT 1 FROM prices p WHERE starts_with(e.model, p.model_pattern)) ORDER BY 1`);
  return data.map((d) => d.model);
}

export async function getLastSync(db: Db): Promise<Date | null> {
  // Every sync starts with an authenticated config request, so the newest token use is the last sync,
  // even when nothing new was sent.
  const [r] = await db.select({ at: max(apiTokens.lastUsedAt) }).from(apiTokens);
  return r?.at ?? null;
}

export async function getCalibrations(db: Db) {
  return db.select().from(limitCalibrations).orderBy(desc(limitCalibrations.hitAt));
}

