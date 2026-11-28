import { IngestPayloadSchema, type IngestPayload, type IngestResult } from '@cuo/core';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { apiTokens, machines, projects, sessions, syncRuns, usageEvents } from '@/db/schema';
import { getSetting } from '@/lib/settings';
import { verifyBearer } from '@/lib/tokens';

export const MAX_BODY_BYTES = 2_000_000;
const CHUNK = 1000;
const basename = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p;

export async function ingest(db: Db, payload: IngestPayload, tokenId: string): Promise<IngestResult> {
  return db.transaction(async (tx) => {
    await tx.insert(machines).values({ id: payload.machineId, name: payload.machineName }).onConflictDoUpdate({ target: machines.id, set: { name: payload.machineName } });
    await tx.update(apiTokens).set({ machineId: payload.machineId }).where(eq(apiTokens.id, tokenId));

    const roots = [...new Set(payload.sessions.map((s) => s.projectRoot))];
    await tx.insert(projects).values(roots.map((r) => ({ rootPath: r, displayName: basename(r) }))).onConflictDoNothing({ target: projects.rootPath });
    const projectIds = new Map((await tx.select({ id: projects.id, rootPath: projects.rootPath }).from(projects).where(inArray(projects.rootPath, roots))).map((p) => [p.rootPath, p.id]));

    const sessionRows = payload.sessions.map((s) => ({
      id: s.id,
      projectId: projectIds.get(s.projectRoot)!,
      machineId: payload.machineId,
      startedAt: new Date(s.startedAt),
      endedAt: new Date(s.endedAt),
      activeSeconds: s.activeSeconds,
      claudeSeconds: s.claudeSeconds,
      gitBranch: s.gitBranch,
    }));
    await tx
      .insert(sessions)
      .values(sessionRows)
      .onConflictDoUpdate({
        target: sessions.id,
        set: {
          projectId: sql`excluded.project_id`,
          machineId: sql`excluded.machine_id`,
          startedAt: sql`excluded.started_at`,
          endedAt: sql`excluded.ended_at`,
          activeSeconds: sql`excluded.active_seconds`,
          claudeSeconds: sql`excluded.claude_seconds`,
          gitBranch: sql`excluded.git_branch`,
        },
      });

    // The CLI always sends whole sessions, so replace their events wholesale.
    await tx.delete(usageEvents).where(inArray(usageEvents.sessionId, payload.sessions.map((s) => s.id)));
    // A message id can appear in two sessions (resumed or forked conversations); keep the last copy
    // so a single INSERT never touches the same key twice.
    const byId = new Map<string, typeof usageEvents.$inferInsert>();
    for (const s of payload.sessions) {
      for (const e of s.events) byId.set(e.id, { ...e, ts: new Date(e.ts), sessionId: s.id, projectId: projectIds.get(s.projectRoot)! });
    }
    const eventRows = [...byId.values()];
    for (let i = 0; i < eventRows.length; i += CHUNK) {
      // Event ids are globally unique message ids; if one moved sessions, the newest copy wins.
      await tx.insert(usageEvents).values(eventRows.slice(i, i + CHUNK)).onConflictDoUpdate({
        target: usageEvents.id,
        set: {
          sessionId: sql`excluded.session_id`, projectId: sql`excluded.project_id`, ts: sql`excluded.ts`, model: sql`excluded.model`,
          speed: sql`excluded.speed`, isSidechain: sql`excluded.is_sidechain`, input: sql`excluded.input`, output: sql`excluded.output`,
          cacheRead: sql`excluded.cache_read`, cacheWrite5m: sql`excluded.cache_write_5m`, cacheWrite1h: sql`excluded.cache_write_1h`,
        },
      });
    }
    await tx.insert(syncRuns).values({ machineId: payload.machineId, eventsAdded: eventRows.length, sessionsTouched: sessionRows.length });
    return { sessions: sessionRows.length, events: eventRows.length };
  });
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function handleIngest(db: Db, req: Request): Promise<Response> {
  const auth = await verifyBearer(db, req.headers.get('authorization'));
  if (!auth) return json({ error: 'Invalid or revoked device token' }, 401);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'Body too large (max 2 MB)' }, 413);
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return json({ error: 'Body too large (max 2 MB)' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Body is not valid JSON' }, 400);
  }
  const parsed = IngestPayloadSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'Invalid payload', issues: parsed.error.issues.slice(0, 20) }, 400);
  if (auth.machineId && auth.machineId !== parsed.data.machineId) {
    return json({ error: 'This token belongs to another machine. Create a new device token for this Mac.' }, 403);
  }
  return json(await ingest(db, parsed.data, auth.tokenId));
}

export async function handleIngestConfig(db: Db, req: Request): Promise<Response> {
  const auth = await verifyBearer(db, req.headers.get('authorization'));
  if (!auth) return json({ error: 'Invalid or revoked device token' }, 401);
  return json({ idleCutoffSeconds: await getSetting(db, 'idle_cutoff') });
}
