import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import type { DateRange } from './range';

/**
 * Shared CTEs. Cost is computed here, on read, from the prices table:
 * each model takes the price row with the longest matching prefix, fast
 * mode multiplies by fast_multiplier, and unmatched models give NULL cost.
 * `pe` = priced events, `ps` = sessions; both carry the canonical project
 * (merges resolved) and leave hidden projects out.
 */
export const BASE = sql`
  mp AS (
    SELECT DISTINCT ON (m.model) m.model, p.input AS p_in, p.output AS p_out, p.cache_read AS p_cr,
           p.cache_write_5m AS p_w5, p.cache_write_1h AS p_w1, p.fast_multiplier AS p_fast
    FROM (SELECT DISTINCT model FROM usage_events) m
    JOIN prices p ON starts_with(m.model, p.model_pattern)
    ORDER BY m.model, length(p.model_pattern) DESC
  ),
  pe AS (
    SELECT e.id, e.session_id, e.ts, e.model, e.speed, e.is_sidechain, c.id AS cpid,
           e.input::float8 AS input, e.output::float8 AS output, e.cache_read::float8 AS cache_read,
           (e.cache_write_5m + e.cache_write_1h)::float8 AS cache_write,
           (e.input + e.output + e.cache_read + e.cache_write_5m + e.cache_write_1h)::float8 AS tokens,
           CASE WHEN mp.model IS NULL THEN NULL ELSE
             (e.input * mp.p_in + e.output * mp.p_out + e.cache_read * mp.p_cr + e.cache_write_5m * mp.p_w5 + e.cache_write_1h * mp.p_w1) / 1e6
             * CASE WHEN e.speed = 'fast' THEN mp.p_fast ELSE 1 END
           END AS cost
    FROM usage_events e
    JOIN projects pr ON pr.id = e.project_id
    JOIN projects c ON c.id = COALESCE(pr.merged_into_id, pr.id)
    LEFT JOIN mp ON mp.model = e.model
    WHERE NOT c.hidden
  ),
  ps AS (
    SELECT s.*, c.id AS cpid, c.display_name AS project_name
    FROM sessions s
    JOIN projects pr ON pr.id = s.project_id
    JOIN projects c ON c.id = COALESCE(pr.merged_into_id, pr.id)
    WHERE NOT c.hidden
  )`;

export const inRange = (col: SQL, r: DateRange): SQL =>
  r.from ? sql`(${col} >= ${r.from.toISOString()}::timestamptz AND ${col} < ${r.to.toISOString()}::timestamptz)` : sql`(${col} < ${r.to.toISOString()}::timestamptz)`;

export const forProject = (col: SQL, projectId?: number): SQL => (projectId == null ? sql`TRUE` : sql`${col} = ${projectId}`);

export async function rows<T>(db: Db, query: SQL): Promise<T[]> {
  const res = (await db.execute(query)) as unknown as { rows: T[] };
  return res.rows;
}
