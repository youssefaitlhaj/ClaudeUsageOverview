# Claude Usage Overview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single-user, Anthropic-themed PWA showing Claude Code usage per project (tokens, API-equivalent USD, active time, activity, plan-limit windows), fed by a manual Mac CLI sync.

**Architecture:** pnpm monorepo. `packages/core` holds pure, tested logic (log parsing, time math, windows, streaks, ingest schema). `packages/cli` reads `~/.claude/projects`, aggregates, and POSTs to the web app. `apps/web` is a Next.js App Router PWA on Vercel with Postgres (Neon in prod, PGlite locally/tests) via Drizzle; cost is computed in SQL on read.

**Tech Stack:** Node 26, TypeScript (strict, ESM), pnpm workspaces, vitest, zod, Next.js (latest stable, App Router, `proxy.ts`), Tailwind CSS v4, Drizzle ORM + `pg` (prod) / `@electric-sql/pglite` (dev/test), `@simplewebauthn/server` + `@simplewebauthn/browser`, `@node-rs/argon2`, `jose`, Recharts, Playwright.

**Spec:** `docs/specs/2026-11-28-claude-usage-pwa-design.md`

## Global Constraints

- Never read, store, or transmit message content, tool output, titles (`custom-title`, `ai-title`, `last-prompt`) or prompts. Only ids, paths, branch, timestamps, model, speed, token counts, sidechain flag.
- Cost is never stored; always computed in SQL from `usage_events` × `prices` (longest `model_pattern` prefix match; `speed='fast'` × `fast_multiplier`).
- Idle cutoff default 300 s; plan default `Pro`, price `20` USD/month; timezone default from the browser at setup; weeks start Monday.
- Ingest upserts by primary key — re-sending any payload must not change totals.
- `/api/ingest*` authenticates only via `Authorization: Bearer <token>` (sha256-hashed in DB, revocable). All other routes need the owner session cookie except `/login`, `/setup`, `/manifest.webmanifest`, `/sw.js`, icons.
- Session cookie: name `cuo_session`, HS256 JWT signed with env `SESSION_SECRET`, HttpOnly, Secure (prod), SameSite=Lax, 30 days.
- Ingest request body ≤ 2 MB (CLI batches to stay under).
- Visuals: original assets only — no Anthropic logos or wordmarks. Light ivory `#F5F4EE` / text `#1F1E1D`; dark charcoal `#1F1E1D` / text `#F5F4EE`; accent clay `#D97757`. Headings Source Serif 4, body Inter, `font-variant-numeric: tabular-nums` on figures. WCAG AA contrast, 44 px touch targets.
- Read `node_modules/next/dist/docs/` before writing Next.js code; load the `frontend-design` and `dataviz` skills before Tasks 11–15.

## Review Focus

1. A log line that is truncated/invalid JSON (Claude Code was killed mid-write) — the parser skips it, the rest of the session still syncs. → test in Task 1.
2. The same assistant `message.id` repeated on several lines, and a session re-synced after it grew — totals count each message once. → tests in Tasks 1 and 8.
3. A model with no price row (new model released) — its tokens still show, cost shows as "unpriced" and Settings lists it, nothing crashes or silently prices at $0. → test in Task 10.
4. A session whose `cwd` no longer exists or isn't a git repo — project root falls back to `cwd`. → test in Task 5.
5. A sync interrupted halfway (network drop) — next sync resends unaccepted sessions; accepted ones are not resent. → test in Task 6.

---

### Task 1: Workspace scaffold + log parser (`packages/core`)

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.nvmrc` (`26`)
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/index.ts`, `packages/core/src/types.ts`, `packages/core/src/parse.ts`
- Test: `packages/core/test/parse.test.ts`, `packages/core/test/fixtures/session-basic.jsonl`, `packages/core/test/fixtures/session-fallback.jsonl`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export interface TokenCounts { input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number }
  export interface ParsedEvent extends TokenCounts { id: string; ts: string; model: string; speed: 'standard' | 'fast'; isSidechain: boolean }
  export type MarkKind = 'prompt' | 'tool' | 'assistant'
  export interface Mark { ts: string; kind: MarkKind }
  export interface ParsedSession { sessionId: string; cwd: string | null; gitBranch: string | null; events: ParsedEvent[]; marks: Mark[] }
  ```
- Produces (`parse.ts`): `parseSessionLines(lines: Iterable<string>, opts?: { sidechain?: boolean }): ParsedSession` and `mergeParsed(main: ParsedSession, ...subagents: ParsedSession[]): ParsedSession` (events concatenated with `isSidechain: true` for subagents; marks from `main` only).

Fixtures are hand-written JSONL using the real record shapes (spec §3) with content fields replaced by `"x"`.

- [ ] **Step 1: Scaffold workspace.** Root `package.json` (`"private": true, "type": "module"`, scripts `test: pnpm -r test`, `typecheck: pnpm -r typecheck`), workspace globs `apps/*`, `packages/*`; core uses vitest + TypeScript, `exports` pointing at `src/index.ts` (consumed as TS source by the other packages via workspace protocol).
- [ ] **Step 2: Write failing tests** in `parse.test.ts`:
  - `dedupes repeated message ids, last wins` — fixture has `msg_A` on 3 lines with output 10, 10, 42 → one event, `output === 42`.
  - `splits cache writes by TTL` — usage with `cache_creation.ephemeral_1h_input_tokens: 6277` → `cacheWrite1h === 6277, cacheWrite5m === 0`; usage without `cache_creation` but `cache_creation_input_tokens: 100` → `cacheWrite5m === 100`.
  - `emits one event per iteration on model fallback` — `session-fallback.jsonl` (two iterations: `claude-fable-5` output 1338, `claude-opus-4-8` output 1773) → events with ids `msg_X:0`, `msg_X:1`, models `claude-fable-5`, `claude-opus-4-8`; a single-iteration message yields one event with id `msg_Y` and top-level usage.
  - `classifies marks` — `type:user` without `toolUseResult` and without `isMeta` → `prompt`; with `toolUseResult` → `tool`; `type:assistant` → `assistant`; other types produce no mark.
  - `skips invalid lines and synthetic model` — a truncated last line and a `model: "<synthetic>"` message are ignored; other events intact.
  - `reads session metadata` — `sessionId`, first non-null `cwd`, first non-null `gitBranch`.
  - `speed` — `usage.speed: "fast"` → `'fast'`, missing → `'standard'`.
  - `mergeParsed marks subagent events as sidechain`.
- [ ] **Step 3: Run** `pnpm --filter @cuo/core test` → FAIL (module missing).
- [ ] **Step 4: Implement** `parseSessionLines` / `mergeParsed`. Dedupe key `message.id ?? requestId`; iterations rule: `usage.iterations?.length > 1` → per-iteration events (iteration `model ?? message.model`), else top-level usage.
- [ ] **Step 5: Run** tests → PASS; `pnpm -r typecheck` clean.
- [ ] **Step 6: Commit** `feat(core): workspace scaffold and Claude Code log parser`.

### Task 2: Session time metrics (`packages/core`)

**Files:** Create `packages/core/src/time.ts`; Test `packages/core/test/time.test.ts`

**Interfaces:**
- Consumes: `Mark` (Task 1).
- Produces: `computeSessionTimes(marks: Mark[], idleCutoffSeconds: number): { startedAt: string; endedAt: string; activeSeconds: number; claudeSeconds: number }`.

Definition (sort marks by ts): `activeSeconds` = Σ consecutive gaps ≤ cutoff; `claudeSeconds` = Σ of those gaps whose later mark is `assistant`. Values rounded to whole seconds.

- [ ] **Step 1: Write failing tests:**
  - `sums gaps under cutoff` — prompt 0s, assistant 30s, tool 40s, assistant 100s → active 100, claude 90.
  - `ignores idle gaps` — prompt 0s, assistant 60s, prompt 3600s, assistant 3660s, cutoff 300 → active 120, claude 120.
  - `unsorted input is sorted` and `single mark → zeros, startedAt === endedAt`.
  - `empty marks throws RangeError`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(core): active and Claude time metrics`.

### Task 3: Ingest payload schema (`packages/core`)

**Files:** Create `packages/core/src/payload.ts`; Test `packages/core/test/payload.test.ts`

**Interfaces:**
- Produces zod schemas + inferred types:
  ```ts
  IngestEvent   = { id, ts (ISO), model, speed: 'standard'|'fast', isSidechain: boolean, input, output, cacheRead, cacheWrite5m, cacheWrite1h (ints ≥ 0) }
  IngestSession = { id, projectRoot, gitBranch: string|null, startedAt, endedAt, activeSeconds, claudeSeconds, events: IngestEvent[] }
  IngestPayload = { machineId: string (uuid), machineName: string, sessions: IngestSession[] (1..500) }
  IngestResult  = { sessions: number; events: number }
  IngestConfig  = { idleCutoffSeconds: number }
  ```
  Exported as `IngestPayloadSchema`, `IngestConfigSchema`, and types `IngestPayload`, `IngestSession`, `IngestEvent`, `IngestResult`, `IngestConfig`.
- [ ] **Step 1: Failing tests** — valid payload parses; negative token count, unknown key (`.strict()`), non-ISO ts, and an event carrying a `content` field are each rejected.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(core): ingest payload schema`.

### Task 4: Limit windows + streaks (`packages/core`)

**Files:** Create `packages/core/src/windows.ts`, `packages/core/src/streaks.ts`; Test `packages/core/test/windows.test.ts`, `packages/core/test/streaks.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface WindowEvent { ts: Date; tokens: number; costUsd: number }
  export interface WindowStatus { start: Date; end: Date; tokens: number; costUsd: number; resetsInSeconds: number; ceilingTokens: number | null; percent: number | null }
  export function currentFiveHourWindow(events: WindowEvent[], now: Date, calibratedTokens: number[]): WindowStatus | null
  export function weeklyWindow(events: WindowEvent[], now: Date, calibratedTokens: number[]): WindowStatus
  export function computeStreaks(activeDays: string[] /* 'YYYY-MM-DD' local, any order */, today: string): { current: number; longest: number }
  ```
- 5-hour blocks: walk events ascending; a block starts at the first event at/after the previous block's end, floored to the hour, and ends 5 h later. Return the block containing `now`, or `null` if none. Weekly: `[now − 7d, now]`; `resetsInSeconds` = when the oldest event in the window drops out (0 if empty). `ceilingTokens` = median of `calibratedTokens` (null if empty); `percent` = tokens / ceiling × 100.
- [ ] **Step 1: Failing tests:**
  - events at 09:20, 10:00, 14:10 (same day), now 14:30 → block 14:00–19:00 containing only the 14:10 event; now 13:00 → block 09:00–14:00, resetsInSeconds 3600.
  - no event in last 5 h → `null`.
  - calibrations `[100, 300, 200]` → ceiling 200; window tokens 50 → percent 25.
  - streaks: days `['2026-11-26','2026-11-27','2026-11-28','2026-11-20']`, today `2026-11-28` → current 3, longest 3; today `2026-11-29` → current 3 (a streak ending yesterday still counts); today `2026-11-30` → current 0, longest 3.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(core): plan-limit windows and streaks`.

### Task 5: CLI scanning, state, project roots (`packages/cli`)

**Files:**
- Create: `packages/cli/package.json` (`bin: { "claude-usage": "./bin/claude-usage.js" }`, runs TS via `node --experimental-strip-types` on Node 26), `packages/cli/src/scan.ts`, `packages/cli/src/state.ts`, `packages/cli/src/projectRoot.ts`, `packages/cli/src/paths.ts`
- Test: `packages/cli/test/scan.test.ts`, `packages/cli/test/projectRoot.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // paths.ts
  export const CLAUDE_PROJECTS_DIR: string   // ~/.claude/projects (override env CLAUDE_USAGE_PROJECTS_DIR)
  export const CONFIG_DIR: string            // ~/.config/claude-usage (override env CLAUDE_USAGE_CONFIG_DIR)
  // scan.ts
  export interface SessionGroup { sessionId: string; mainPath: string; subagentPaths: string[]; fingerprint: string }
  export function scanSessions(root: string): Promise<SessionGroup[]>
  export function loadGroup(g: SessionGroup): Promise<ParsedSession>   // reads files line-by-line (readline), uses parseSessionLines + mergeParsed
  // state.ts
  export type SyncState = Record<string, string>   // sessionId -> fingerprint
  export function readState(): Promise<SyncState>; export function writeState(s: SyncState): Promise<void>   // atomic write (tmp + rename)
  // projectRoot.ts
  export function resolveProjectRoot(cwd: string): string   // memoized
  ```
- `fingerprint` = `${Σ sizes}:${max mtimeMs}` across main + subagent files. Subagents at `<dir>/<sessionId>/subagents/agent-*.jsonl`.
- `resolveProjectRoot`: `git -C <cwd> rev-parse --path-format=absolute --git-common-dir` (execFileSync, stdio ignored, 2 s timeout); if output ends in `/.git` return its parent; on any error or missing dir return `cwd`.
- [ ] **Step 1: Failing tests:**
  - scan a temp dir with `projA/s1.jsonl`, `projA/s1/subagents/agent-a.jsonl`, `projB/s2.jsonl` → two groups, `s1` has one subagent path; touching a file changes its fingerprint.
  - `resolveProjectRoot` on a temp git repo subdir → repo root; on a worktree (`git worktree add`) → main repo root; on a non-existent path → that path; on a non-git dir → that dir.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(cli): session scanning, sync state and project roots`.

### Task 6: CLI commands `login`, `sync`, `status`

**Files:**
- Create: `packages/cli/bin/claude-usage.js`, `packages/cli/src/main.ts` (arg dispatch with `node:util` `parseArgs`), `packages/cli/src/config.ts`, `packages/cli/src/commands/login.ts`, `packages/cli/src/commands/sync.ts`, `packages/cli/src/commands/status.ts`, `packages/cli/src/retention.ts`
- Test: `packages/cli/test/sync.test.ts`, `packages/cli/test/retention.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5; `IngestPayloadSchema`, `IngestConfig`, `IngestResult`.
- Produces:
  ```ts
  export interface CliConfig { url: string; token: string; machineId: string; machineName: string }
  export function readConfig(): Promise<CliConfig | null>; export function writeConfig(c: CliConfig): Promise<void>  // file mode 0600
  export function buildSessions(groups: ParsedSession[], idleCutoffSeconds: number): IngestSession[]  // drops sessions with no events
  export function batchSessions(sessions: IngestSession[], maxBytes = 2_000_000): IngestSession[][]
  export function runSync(opts: { full: boolean; fetch?: typeof fetch }): Promise<{ sessions: number; events: number; skipped: number }>
  export function raiseRetention(settingsPath: string, days = 365): Promise<'raised' | 'already' >  // preserves all other keys
  ```
- `login --url <url>`: prompts for the token (hidden input via `readline`), verifies with `GET /api/ingest/config`, writes config (`machineId` = `crypto.randomUUID()` first time, `machineName` = `os.hostname()`), then asks `Raise Claude Code log retention to 365 days? (Y/n)` → `raiseRetention('~/.claude/settings.json')`.
- `sync`: config required (else exit 1 with "Run claude-usage login first"); GET config → scan → filter unchanged (unless `--full`) → load → `buildSessions` → `batchSessions` → POST each batch; after each 2xx, merge that batch's fingerprints into state and `writeState`. Non-2xx → print status + body, exit 1 (state keeps prior batches). Prints `Synced N sessions, M events (K unchanged)`.
- `status`: prints URL, machine name, last sync (from state file mtime), count of changed sessions pending.
- [ ] **Step 1: Failing tests** (use env overrides for dirs, injected `fetch` mock):
  - `first sync posts all sessions; second sync posts nothing`.
  - `interrupted sync resumes` — mock fails the 2nd of 3 batches (force tiny `maxBytes`) → exit error; rerun with healthy mock posts only sessions from batches 2–3.
  - `--full resends everything`.
  - `payload contains no content` — serialized request bodies never contain the fixture's sentinel string `SECRET_PROMPT_TEXT` (placed in message content in fixtures).
  - `raiseRetention` sets `cleanupPeriodDays: 365`, keeps other keys, returns `'already'` when ≥ 365; creates the file if missing.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Manual check:** `CLAUDE_USAGE_CONFIG_DIR=$(mktemp -d) node packages/cli/bin/claude-usage.js status` prints "not logged in".
- [ ] **Step 6: Commit** `feat(cli): login, sync and status commands`.

### Task 7: Web scaffold, database schema, test harness

**Files:**
- Create: `apps/web` via `pnpm create next-app@latest apps/web --ts --tailwind --app --src-dir --eslint --use-pnpm --yes --import-alias "@/*"`, then add `@cuo/core` workspace dep.
- Create: `apps/web/src/db/schema.ts`, `apps/web/src/db/client.ts`, `apps/web/src/db/seed-prices.ts`, `apps/web/drizzle.config.ts`, `apps/web/drizzle/` (generated migrations), `apps/web/vitest.config.ts`, `apps/web/test/db.ts`, `apps/web/.env.example`
- Test: `apps/web/test/schema.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // schema.ts — Drizzle tables exactly as spec §4 (+ passkeys, login_attempts); numeric prices as doublePrecision; timestamps timestamptz
  export const machines, apiTokens, projects, sessions, usageEvents, prices, limitCalibrations, settings, syncRuns, passkeys, loginAttempts
  // client.ts
  export type Db = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>
  export function getDb(): Db   // DATABASE_URL 'pglite:<dir>' → PGlite (dir or memory with 'pglite:memory'); else node-postgres Pool; singleton
  export async function migrateDb(db: Db): Promise<void>  // runs drizzle migrations
  // seed-prices.ts
  export const SEED_PRICES: Array<typeof prices.$inferInsert>  // values from spec §5, fast_multiplier 2
  export async function seedPrices(db: Db): Promise<void>      // insert ... on conflict do nothing
  // test/db.ts
  export async function makeTestDb(): Promise<Db>   // fresh in-memory PGlite, migrated, prices seeded
  ```
- Indexes: `usage_events(ts)`, `usage_events(session_id)`, `usage_events(project_id, ts)`, `sessions(project_id, started_at)`.
- `.env.example`: `DATABASE_URL=pglite:.data/dev`, `SESSION_SECRET=`, `WEBAUTHN_RP_ID=localhost`, `WEBAUTHN_ORIGIN=http://localhost:3000`.
- Scripts: `db:generate`, `db:migrate` (tsx script calling `migrateDb` + `seedPrices`), `test`, `typecheck`.
- [ ] **Step 1: Failing test** `schema.test.ts`: `makeTestDb()` → 11+ prices seeded; inserting the same `usage_events` id twice with `onConflictDoUpdate` leaves one row.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** schema, generate migration, client, seed. **Step 4: Run** → PASS; `pnpm --filter web build` succeeds.
- [ ] **Step 5: Commit** `feat(web): Next.js scaffold, database schema and test harness`.

### Task 8: Ingest API + device tokens

**Files:**
- Create: `apps/web/src/app/api/ingest/route.ts` (POST), `apps/web/src/app/api/ingest/config/route.ts` (GET), `apps/web/src/lib/tokens.ts`, `apps/web/src/lib/ingest.ts`
- Test: `apps/web/test/ingest.test.ts`

**Interfaces:**
- Consumes: `IngestPayloadSchema`, `Db`, schema tables.
- Produces:
  ```ts
  // tokens.ts
  export function createDeviceToken(db: Db, machineName: string): Promise<{ token: string; id: string }>  // 32 random bytes base64url, prefixed 'cuo_'; stores sha256
  export function verifyBearer(db: Db, header: string | null): Promise<{ tokenId: string; machineId: string | null } | null> // updates last_used_at; rejects revoked
  export function revokeDeviceToken(db: Db, id: string): Promise<void>
  // ingest.ts
  export function ingest(db: Db, payload: IngestPayload, tokenId: string): Promise<IngestResult>
  ```
- `ingest` in one transaction: upsert machine (id from payload; binds token → machine on first use); upsert project by `root_path` (display_name = basename); upsert sessions (`project_id` resolved from root); upsert usage_events (`on conflict (id) do update` all token fields); insert `sync_runs`. Events with a `session_id` whose project was merged keep pointing at the original project — merges resolve at query time.
- Route: 401 on bad token, 413 if `content-length` > 2 MB, 400 with zod issues on invalid body, 200 `IngestResult`. Config route returns `{ idleCutoffSeconds }` from settings (default 300).
- [ ] **Step 1: Failing tests** (call route `POST` with `new Request(...)`, `getDb` mocked to `makeTestDb()`):
  - no/invalid/revoked token → 401.
  - valid payload → 200, counts match; posting it again → same row counts (idempotent); posting a grown version of the session (one extra event, updated `endedAt`) → event count +1, session updated.
  - payload with an extra `content` key → 400.
  - config GET returns 300 by default and the stored value after `settings.idle_cutoff = 600`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): ingest API with device tokens`.

### Task 9: Owner auth (setup, password, passkey, session)

**Files:**
- Create: `apps/web/src/lib/session.ts`, `apps/web/src/lib/password.ts`, `apps/web/src/lib/passkeys.ts`, `apps/web/src/proxy.ts`, `apps/web/src/app/(auth)/setup/page.tsx`, `apps/web/src/app/(auth)/login/page.tsx`, `apps/web/src/app/(auth)/actions.ts`, `apps/web/src/app/api/auth/passkey/[step]/route.ts`
- Test: `apps/web/test/auth.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // session.ts
  export function createSessionCookie(): Promise<string>            // JWT { sub: 'owner' }, exp 30d
  export function verifySessionCookie(value: string | undefined): Promise<boolean>
  export function requireOwner(): Promise<void>                     // server-side guard: redirect('/login') if invalid
  // password.ts
  export function isSetUp(db: Db): Promise<boolean>                 // settings.password_hash exists
  export function setPassword(db: Db, password: string): Promise<void>  // min 12 chars, argon2id
  export function checkPassword(db: Db, ip: string, password: string): Promise<'ok' | 'bad' | 'locked'>  // locked after 5 failures / 15 min per ip
  // passkeys.ts — wraps @simplewebauthn/server; challenge kept in a short-lived HttpOnly cookie 'cuo_chal' (5 min)
  export function registrationOptions(db: Db), verifyRegistration(db: Db, body, expectedChallenge), authenticationOptions(db: Db), verifyAuthentication(db: Db, body, expectedChallenge)
  ```
- Route `[step]` ∈ `register-options | register-verify | login-options | login-verify`; register steps require an owner session (or no owner yet during setup).
- `proxy.ts`: redirect to `/setup` when `isSetUp` is false (queried, not cached in a cookie), to `/login` when no valid session cookie; matcher excludes `/api/ingest`, `/api/auth`, `/login`, `/setup`, `/_next`, `/manifest.webmanifest`, `/sw.js`, `/icons`.
- `/setup` only works while `isSetUp` is false (otherwise 404): set password, then optional "Add passkey" button.
- [ ] **Step 1: Failing tests:** cookie round-trip valid, tampered/expired invalid; `setPassword` rejects < 12 chars; `checkPassword` ok/bad and `locked` on 6th failure within 15 min; setup action refuses when already set up; passkey verify rejects a mismatched challenge (use `@simplewebauthn/server` with a mocked verification result for the happy path).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (pages minimal here; styled in Task 11). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): owner setup, password and passkey login`.

### Task 10: Stats query layer

**Files:**
- Create: `apps/web/src/lib/stats/range.ts`, `apps/web/src/lib/stats/cost.ts`, `apps/web/src/lib/stats/queries.ts`
- Test: `apps/web/test/stats.test.ts`

**Interfaces:**
- Consumes: `Db`, Task 4 functions.
- Produces:
  ```ts
  // range.ts
  export type RangeKey = 'today' | '7d' | '30d' | 'month' | 'all' | 'custom'
  export interface DateRange { key: RangeKey; from: Date | null; to: Date }   // from null = all
  export function parseRange(params: { range?: string; from?: string; to?: string }, tz: string, now?: Date): DateRange
  // cost.ts
  export const pricedEvents: SQL   // CTE: usage_events joined to longest-prefix price; cost_usd NULL when unpriced; canonical_project_id = coalesce(projects.merged_into_id, projects.id); hidden projects excluded
  // queries.ts (all take db, and tz where days matter)
  export interface Totals { costUsd: number; unpricedTokens: number; tokens: TokenCounts & { total: number }; activeSeconds: number; claudeSeconds: number; sessions: number; subagentCostShare: number }
  getTotals(db, range, projectId?): Promise<Totals>
  getDailySeries(db, range, tz, projectId?): Promise<Array<{ day: string; costUsd: number; tokens: number }>>  // gap-filled days
  getModelBreakdown(db, range, projectId?): Promise<Array<{ model: string; costUsd: number | null; tokens: number }>>
  listProjects(db, range): Promise<Array<{ id: string; name: string; costUsd: number; tokens: number; activeSeconds: number; sessions: number; lastActive: string }>>
  getProject(db, id): Promise<{ id; name; rootPaths: string[]; hidden: boolean } | null>
  listSessions(db, f: { range; projectId?; model?; minCostUsd?; limit; cursor? }): Promise<{ rows: Array<{ id; project; startedAt; activeSeconds; costUsd; tokens; models: string[] }>; nextCursor: string | null }>
  getSession(db, id): Promise<{ ...; tokens: TokenCounts; claudeSeconds: number; events: Array<{ ts; model; costUsd; tokens }> } | null>
  getActivity(db, tz, now): Promise<{ days: Array<{ day: string; costUsd: number; tokens: number }> /* last 365 */; hourWeekday: number[][] /* [7 Mon..Sun][24] tokens */; streaks: { current: number; longest: number } }>
  getLimitStatus(db, now): Promise<{ fiveHour: WindowStatus | null; weekly: WindowStatus }>
  getUnpricedModels(db): Promise<string[]>
  getLastSync(db): Promise<Date | null>
  ```
- Session-level metrics (active/claude seconds, session count) attribute a session to the range by `started_at`; token/cost metrics by event `ts`. Days bucket with `(ts AT TIME ZONE $tz)::date`.
- [ ] **Step 1: Failing tests** with seeded fixture data (2 projects, one merged into the other, one hidden; models `claude-opus-5-5` standard + fast, `claude-haiku-4-5-20251001`, and unpriced `claude-future-9`):
  - opus-5-5 event `{input 1_000_000}` costs 4; same event with speed fast costs 8; `cacheWrite1h 1_000_000` costs 8; `claude-haiku-4-5-20251001` matches the `claude-haiku-4-5` row.
  - unpriced model: tokens counted, `costUsd` excludes it, `unpricedTokens` > 0, `getUnpricedModels` returns `['claude-future-9']`.
  - merged project totals roll into canonical project; hidden project excluded from `listProjects` and totals.
  - `getDailySeries` returns zero-filled days and buckets an event at 23:30Z into the next day for `tz='Africa/Casablanca'` when that offset is +01:00 (pick a fixture date where it is).
  - `parseRange('7d')` from = start of local day 6 days before today.
  - `subagentCostShare` = sidechain cost / total.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): stats query layer with cost-on-read`.

### Task 11: Design system + app shell

Load `frontend-design` and `dataviz` skills first.

**Files:**
- Create: `apps/web/src/app/globals.css` (Tailwind v4 `@theme` tokens), `apps/web/src/app/layout.tsx` (fonts via `next/font/google`: Source Serif 4, Inter; theme bootstrap script), `apps/web/src/app/(app)/layout.tsx` (calls `requireOwner`), `apps/web/src/components/shell/{Sidebar,BottomTabs,ThemeToggle,RangePicker,LastSynced,StatCard,Card,EmptyState}.tsx`, `apps/web/src/lib/format.ts`
- Test: `apps/web/test/format.test.ts`

**Interfaces:**
- Produces: `formatUsd(n: number | null): string` (`$1,234.56`, `< $0.01`, `—` for null), `formatTokens(n): string` (`950`, `12.4K`, `3.1M`, `1.2B`), `formatDuration(seconds): string` (`45s`, `12m`, `3h 05m`), `formatRelative(date, now): string` (`just now`, `2h ago`, `3d ago`).
- Components: `<StatCard label value delta? hint? />`, `<RangePicker value />` (writes `?range=`), `<LastSynced at />` (amber when > 24 h, with hint "run claude-usage sync"), `<ThemeToggle />` (system/light/dark, persisted in `localStorage['cuo-theme']`, applied via `data-theme` on `<html>` before paint).
- Nav items in order: Overview `/`, Projects `/projects`, Sessions `/sessions`, Activity `/activity`, Settings `/settings`. Bottom tabs < 768 px (safe-area inset padding), collapsible sidebar ≥ 768 px.
- [ ] **Step 1: Failing tests** for the four formatters with the exact strings above.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** tokens, shell, components; style `/login` and `/setup`.
- [ ] **Step 4: Run** tests → PASS; `pnpm --filter web dev`, check light/dark/system and mobile/desktop widths in the browser.
- [ ] **Step 5: Commit** `feat(web): Anthropic-inspired design system and app shell`.

### Task 12: Overview page

**Files:** Create `apps/web/src/app/(app)/page.tsx`, `apps/web/src/components/charts/{TrendChart,ModelBreakdown}.tsx`, `apps/web/src/components/overview/{TopProjects,LimitCards,PlanValue}.tsx`

**Interfaces:** Consumes `parseRange`, `getTotals`, `getDailySeries`, `getModelBreakdown`, `listProjects`, `getLimitStatus`, `getLastSync`, settings `plan`/`plan_price`; `limitCalibrations` insert via server action `recordLimitHit(window: '5h' | 'week')`.

Content: KPI row (Cost, Tokens, Active time, Sessions, Plan value = cost ÷ (plan price × months in range, min 1) shown as `12.4×`), trend area chart (cost, toggle tokens), model breakdown bars, top 5 projects, limit cards (tokens/cost, countdown, % when calibrated, "I hit my limit" button), unpriced-model warning banner linking to Settings, empty state when no data ("Run `claude-usage sync` on your Mac").

- [ ] **Step 1:** Add test `apps/web/test/overview-actions.test.ts`: `recordLimitHit('5h')` stores a calibration with the current window's tokens and cost.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; verify page with dev DB seeded by a real `claude-usage sync` against `localhost:3000`.
- [ ] **Step 5: Commit** `feat(web): overview dashboard`.

### Task 13: Projects

**Files:** Create `apps/web/src/app/(app)/projects/page.tsx`, `apps/web/src/app/(app)/projects/[id]/page.tsx`, `apps/web/src/app/(app)/projects/actions.ts`, `apps/web/src/components/projects/{ProjectTable,ProjectActions}.tsx`

**Interfaces:**
- Produces server actions: `renameProject(id: string, name: string)`, `mergeProjects(sourceId: string, targetId: string)` (sets `merged_into_id`; rejects self-merge and chains — target must itself be canonical; re-points projects already merged into source), `setProjectHidden(id: string, hidden: boolean)`, `unmergeProject(id: string)`.
- List: sortable by cost / tokens / time / last active (`?sort=`), mobile renders cards. Detail: KPI row, trend, models, subagent share, recent sessions, folder paths, actions menu.
- [ ] **Step 1: Failing tests** `apps/web/test/projects-actions.test.ts`: merge A→B makes `listProjects` show B with A's totals; merging B→C after A→B re-points A to C; self-merge throws; hide removes from list; unmerge restores.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): projects list, detail, rename, merge and hide`.

### Task 14: Sessions

**Files:** Create `apps/web/src/app/(app)/sessions/page.tsx`, `apps/web/src/app/(app)/sessions/[id]/page.tsx`, `apps/web/src/components/sessions/{SessionFilters,SessionList,SessionTimeline}.tsx`

Consumes `listSessions` (filters in URL: `project`, `model`, `minCost`, `range`, `cursor`; "Load more" pagination) and `getSession` (token split, active vs Claude time, per-call timeline chart, git branch, models).

- [ ] **Step 1:** Extend `stats.test.ts`: `listSessions` filters by project/model/minCost and paginates with a stable cursor (ordering `started_at desc, id desc`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): sessions list and detail`.

### Task 15: Activity

**Files:** Create `apps/web/src/app/(app)/activity/page.tsx`, `apps/web/src/components/activity/{YearHeatmap,HourWeekdayGrid,StreakCards}.tsx`

Consumes `getActivity`. Heatmap: hand-built SVG, 53 weeks × 7 rows Monday-first, 5 clay intensity steps by quantile of non-zero days, horizontally scrollable on mobile with today in view, per-cell tooltip (`Nov 28 · $12.40 · 1.2M tokens`). Hour×weekday grid in the same scale. Streak cards: current, longest, busiest weekday, busiest hour.

- [ ] **Step 1:** Add `apps/web/test/heatmap.test.ts` for exported `bucketLevels(values: number[]): number[]` → zeros map to 0, non-zero values map to 1–4 by quartile.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): activity heatmap and streaks`.

### Task 16: Settings

**Files:** Create `apps/web/src/app/(app)/settings/page.tsx`, `apps/web/src/app/(app)/settings/actions.ts`, `apps/web/src/components/settings/{PlanForm,PreferencesForm,PriceTable,Devices,Security,Calibrations}.tsx`

**Interfaces:** server actions `savePlan(plan: 'Pro' | 'Max 5x' | 'Max 20x' | 'Team' | 'Custom', priceUsd: number)`, `savePreferences({ idleCutoffSeconds: 60..3600, timezone: IANA string })`, `upsertPrice(row)`, `deletePrice(pattern)`, `createDevice(name) → { token }` (shown once with copy button + `claude-usage login --url <origin>` snippet), `revokeDevice(id)`, `changePassword(current, next)`, `deletePasskey(id)` (always allowed — the password remains as a fallback), `deleteCalibration(id)`.

Shows unpriced models at top of the price table with "Add price". Idle cutoff field notes: "Applies to future syncs — run `claude-usage sync --full` to recompute history."

- [ ] **Step 1: Failing tests** `apps/web/test/settings-actions.test.ts`: invalid timezone rejected; cutoff out of range rejected; `upsertPrice` for an unpriced model makes `getUnpricedModels` empty and totals include it; `revokeDevice` makes `verifyBearer` return null; `changePassword` with wrong current password fails.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web): settings`.

### Task 17: PWA (installable + offline) and smoke test

**Files:** Create `apps/web/src/app/manifest.ts`, `apps/web/public/icons/{icon-192,icon-512,maskable-512,apple-touch-icon}.png` (original mark: clay rounded square with an ivory ascending three-bar glyph; generate from an SVG source `apps/web/public/icons/icon.svg`), `apps/web/public/sw.js`, `apps/web/src/components/pwa/{RegisterSW,OfflineBanner}.tsx`, `apps/web/playwright.config.ts`, `apps/web/e2e/smoke.spec.ts`

- Manifest: name "Claude Usage Overview", short_name "Usage", `display: standalone`, theme/background colors from tokens, icons above.
- `sw.js`: precache app shell + offline page on install; navigation and `GET` same-origin requests (excluding `/api/ingest*`, `/api/auth*`) use network-first with cache fallback, storing responses with a `x-cuo-cached-at` timestamp; `OfflineBanner` shows `Offline · data from <formatRelative>` when `navigator.onLine === false` or the page came from cache.
- Playwright smoke (DATABASE_URL `pglite:memory`, seeded via a test-only `globalSetup` that runs migrations, sets a password, and ingests a fixture payload): log in with password at 390×844 and 1440×900 viewports → Overview shows the fixture's cost figure, bottom tabs visible on mobile / sidebar on desktop; `manifest.webmanifest` returns 200 with `display: standalone`.
- [ ] **Step 1: Write** `smoke.spec.ts`. **Step 2: Run** `pnpm --filter web exec playwright test` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; Lighthouse PWA "installable" check in Chrome DevTools passes.
- [ ] **Step 5: Commit** `feat(web): installable PWA with offline cache`.

### Task 18: Deploy + docs

Load `vercel:marketplace` and `vercel:deploy` skills first; requires the user's Vercel login (`npm i -g vercel && vercel login`).

**Files:** Create `README.md` (what it is, privacy statement, local dev, deploy, CLI install `pnpm --filter @cuo/cli link --global`, `claude-usage login/sync/status`), `apps/web/vercel.ts` only if a non-default setting is needed.

- [ ] **Step 1:** Push repo to `origin` (`https://github.com/youssefaitlhaj/ClaudeUsageOverview.git`) after user confirmation.
- [ ] **Step 2:** `vercel link` (root dir `apps/web`), provision Neon Postgres through the Vercel Marketplace, set env `SESSION_SECRET` (`openssl rand -base64 32`), `WEBAUTHN_RP_ID` (deployment host), `WEBAUTHN_ORIGIN` (`https://<host>`); `DATABASE_URL` comes from the integration.
- [ ] **Step 3:** Run `db:migrate` against Neon; deploy preview; open `/setup`, set password, add passkey, create a device token.
- [ ] **Step 4:** `claude-usage login --url https://<host>` then `claude-usage sync` → Overview totals on phone and desktop match `claude-usage` summary; install to home screen on the phone.
- [ ] **Step 5:** Promote to production; commit README `docs: setup, deploy and CLI usage`.
