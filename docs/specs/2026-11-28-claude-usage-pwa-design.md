# Claude Usage Overview — Design Spec

Date: 2026-11-28 · Status: agreed (grilling session)

A premium, Anthropic-themed PWA showing Claude Code usage per project: tokens,
API-equivalent dollars, active time, activity patterns and plan-limit windows.
Single user, data from one Mac, viewable anywhere (web + installable mobile).

## 1. Scope

In:
- Claude Code local session logs only (`~/.claude/projects/**/*.jsonl`).
- One user, one machine (records carry `machineId` so a second Mac is additive).
- Core: overview totals by date range, per-project tokens/cost/active time,
  daily trend chart, model breakdown, session list with filters.
- Extras: activity heatmap + busiest hours/days + streaks; plan-limit tracker
  (5-hour and weekly windows, reset countdown, calibration).

Out (non-goals): claude.ai chat usage, Anthropic Admin API, multi-user,
background sync daemon, budgets/push alerts, tool & cache insights page,
non-USD currency, session titles or any conversation content.

## 2. Architecture

```
Mac                                   Vercel
┌───────────────────────┐   HTTPS    ┌──────────────────────────┐
│ claude-usage CLI      │──────────▶ │ Next.js app (PWA)        │
│  login / sync         │  bearer    │  /api/ingest  (token)    │
│  reads ~/.claude/...  │  token     │  pages + server actions  │
│  state: ~/.config/... │            │  (session cookie)        │
└───────────────────────┘            └───────────┬──────────────┘
                                                 │
                                         Neon Postgres
```

- Monorepo (pnpm workspaces):
  - `apps/web` — Next.js App Router PWA, deployed to Vercel.
  - `packages/cli` — Node/TypeScript CLI `claude-usage`, installed globally from the repo.
  - `packages/core` — shared types, log parser, ingest payload schema (zod),
    pricing + active-time math (pure functions, unit tested).
- Database: Neon Postgres via Vercel Marketplace. Migrations checked in.
- Sync is **manual only** (`claude-usage sync`). The Mac never needs to stay on.
  UI shows "Last synced X ago" everywhere.

## 3. Data source facts (verified on this Mac)

- One JSONL file per session: `~/.claude/projects/<encoded-cwd>/<sessionId>.jsonl`.
- Subagent logs: `<encoded-cwd>/<sessionId>/subagents/agent-*.jsonl`
  (records have `isSidechain: true`, same `sessionId`).
- Relevant record fields: `type`, `timestamp`, `sessionId`, `cwd`, `gitBranch`,
  `isSidechain`, `requestId`, `message.id`, `message.model`, `message.usage`.
- **Duplicates:** the same assistant `message.id` appears on several lines
  (streamed content blocks). Dedupe key = `message.id` (fallback `requestId`);
  last occurrence wins.
- `usage` fields: `input_tokens`, `output_tokens`, `cache_read_input_tokens`,
  `cache_creation_input_tokens`, `cache_creation.ephemeral_5m_input_tokens`,
  `cache_creation.ephemeral_1h_input_tokens`, optional `iterations[]`
  (model fallback: each iteration has its own `model` and token counts).
- Records with `type` of `user` drive active-time measurement (timestamps only).
- Ignored: all message content, tool results, `custom-title`/`ai-title`/`last-prompt`.
- Claude Code deletes logs after `cleanupPeriodDays` (default 30). The CLI
  `login` step offers to set it to 365 in `~/.claude/settings.json`.

## 4. Data model (Postgres)

```
machines(id, name, created_at)
api_tokens(id, machine_id, token_hash, created_at, last_used_at, revoked_at)

projects(id, root_path UNIQUE, display_name, merged_into_id NULL, hidden bool)
  -- root_path = git repo root of cwd (worktrees/subdirs roll up), else cwd.
  -- merge: set merged_into_id; queries resolve to the canonical project.

sessions(id = sessionId, project_id, machine_id, started_at, ended_at,
         active_seconds, claude_seconds, git_branch)

usage_events(id = message.id, session_id, project_id, ts, model, speed,
             is_sidechain, input, output, cache_read,
             cache_write_5m, cache_write_1h)
  -- one row per billed model call; fallback iterations become extra rows
  -- with id = message.id || ':' || index.

prices(model_pattern PK, input, output, cache_read, cache_write_5m,
       cache_write_1h, fast_multiplier)         -- USD per MTok; longest
                                                -- prefix match on model
passkeys(credential_id PK, public_key, counter, transports, created_at)
login_attempts(ip, at)
limit_calibrations(id, window ('5h'|'week'), hit_at, tokens_in_window,
                   cost_in_window)
settings(key, value)          -- plan, plan_price, idle_cutoff, timezone,
                              -- password_hash
sync_runs(id, machine_id, at, events_added, sessions_touched)
```

- Cost is **computed on read** (SQL join on `prices`), never stored, so price
  edits fix history. Models with no matching price are flagged in the UI.
- Ingest is idempotent: upsert by primary keys.

## 5. Metrics definitions

- **Tokens:** input + output + cache read + cache write (shown split and total).
- **Cost (API-equivalent):** Σ tokens × per-model price per category;
  `speed = 'fast'` events × `fast_multiplier` (2). Seed prices (USD/MTok,
  input/output/cache read/5m write/1h write): fable-5-2 8/40/0.20/10/16;
  fable-5-1 10/50/0.25/12.5/20; fable-5 10/50/1.00/12.5/20; opus-5-5
  4/20/0.20/5/8; opus-5, opus-4-8/4-7/4-6 5/25/0.50/6.25/10; sonnet-5-5
  2/10/0.10/2.5/4; sonnet-5 2/10/0.20/2.5/4; sonnet-4-6 3/15/0.30/3.75/6;
  haiku-5-5 0.10/0.50/0.01/0.125/0.20 (its >100K-prompt tier is ignored —
  known approximation); haiku-4-5 1/5/0.10/1.25/2. `<synthetic>` events
  are dropped by the parser.
- **Plan value:** API-equivalent cost of the period ÷ plan price (Pro, $20/mo default).
- **Active time:** within a session, sort all user+assistant timestamps; sum
  consecutive gaps ≤ idle cutoff (default 5 min); larger gaps contribute 0.
- **Claude working time:** Σ (last assistant timestamp − preceding user prompt
  timestamp) per turn, gaps over the cutoff excluded.
- **Subagents:** included in parent session/project totals; "subagent share" =
  sidechain cost ÷ total cost.
- **Days/weeks:** user's local timezone (stored in settings), weeks start Monday.
- **Streak:** consecutive local days with ≥ 1 usage event.

## 6. Plan-limit tracker

- 5-hour window: rolling window starting at first event after the previous
  window expired (matches Claude's session-block behaviour); shows tokens/cost
  used and countdown to reset. Weekly window: last 7 days rolling, with reset
  countdown.
- "I hit my limit" button stores a calibration (tokens and cost in the current
  window). Once ≥ 1 calibration exists for a window type, show % used against
  the median calibrated ceiling. Before that: usage + countdown only.
- Labelled "estimated from local logs".

## 7. CLI (`claude-usage`)

- `claude-usage login --url <app-url>`: user pastes a token created in
  Settings → Devices; stores `{url, token, machineId}` in
  `~/.config/claude-usage/config.json` (0600). Offers to raise `cleanupPeriodDays`.
- `claude-usage sync [--full]`: groups log files per session (main file +
  its `subagents/*.jsonl`), fingerprints each group (sizes + max mtime) and
  compares with `~/.config/claude-usage/state.json`. Changed groups are
  re-parsed in full (time math needs the whole session; files are
  per-session so this stays cheap). Fetches `idleCutoffSeconds` from
  `GET /api/ingest/config`, computes session aggregates, POSTs batches
  (≤ 2 MB) to `/api/ingest`, and only records a fingerprint after its batch
  is accepted. `--full` ignores state (use after changing the idle cutoff).
  Safe to re-run: ingest upserts.
- `claude-usage status`: last sync time, pending files, configured URL.
- Payload contains only: ids, cwd/root path, git branch, timestamps, model,
  token counts, sidechain flag, session aggregates. Never content.

## 8. Auth

- Single owner. First visit with no owner → setup screen: set password
  (argon2id hash) and optionally register a passkey (WebAuthn).
- Login: passkey (Face ID / Touch ID) or password. Signed HttpOnly, Secure,
  SameSite=Lax session cookie, 30-day lifetime. Rate-limit password attempts.
- `/api/ingest` accepts only `Authorization: Bearer <token>`; tokens are
  random 32-byte, stored hashed, revocable in Settings → Devices.

## 9. UI

Sections (bottom tab bar on phone, collapsible sidebar on desktop):
1. **Overview** — date-range picker (Today / 7d / 30d / Month / All / custom);
   KPI cards (cost, tokens, active time, sessions, plan value); daily cost/token
   trend; model breakdown; top projects; plan-limit cards; last-synced badge.
2. **Projects** — sortable list (cost, tokens, time, last active); project
   detail with its own trend, models, sessions, subagent share; rename / merge /
   hide actions.
3. **Sessions** — filterable list (project, model, date, min cost); session
   detail with token split, timeline, active vs Claude time.
4. **Activity** — year heatmap, hour-of-day × weekday grid, streaks.
5. **Settings** — plan + price, idle cutoff, timezone, price table editor,
   devices/tokens, passkeys/password, theme override, limit calibrations.

Visual language — Anthropic-inspired, original assets (no Anthropic logos):
- Light: ivory background (#F5F4EE-ish), near-black text, clay accent (#D97757-ish).
- Dark: warm charcoal (#1F1E1D-ish), ivory text, same clay accent.
- Serif display headings, clean sans body, tabular numerals for figures.
- Follows `prefers-color-scheme`, manual override persisted.
- Subtle motion, generous spacing, accessible contrast (WCAG AA), 44px touch targets.

PWA: manifest, icons, installable; service worker caches app shell + last
fetched data (stale-while-revalidate); offline banner "offline · data from <time>".

## 10. Testing

- `packages/core`: unit tests (vitest) for parser dedupe, iteration handling,
  sidechain attribution, active/Claude time, cost math, window computation —
  fixtures built from real record shapes (content stripped).
- CLI: integration test syncing a fixture directory against a mock ingest server;
  incremental re-run adds zero rows.
- Web: ingest route tests (auth, idempotency, validation); one Playwright smoke
  for login → overview renders on mobile and desktop viewports.

## 11. Defaults

Local timezone, Monday week start, data retained forever, `*.vercel.app`
domain, first sync backfills all logs currently on disk.
