# Usage Overview

A private, installable web app that shows your Claude Code usage per project:
tokens, API-equivalent cost, active time, activity patterns and plan-limit windows.
It works on desktop and phone, in light and dark mode.

## How it works

```
Mac: claude-usage sync ──HTTPS + device token──▶ Next.js app (Vercel) ──▶ Postgres (Neon)
     reads ~/.claude/projects                     you sign in with a passkey or password
```

- **Privacy:** the CLI sends numbers and metadata only: session and message ids,
  project folder, git branch, timestamps, model, token counts. Prompts, code,
  tool output and session titles never leave your Mac.
- **Cost** is the API-equivalent price of your tokens at list prices
  (USD per million tokens, editable in Settings). It's computed when you view it,
  so changing a price corrects all history.
- **Active time** adds up gaps between messages and skips gaps longer than the idle
  cutoff (5 minutes by default). Claude's working time is shown separately.
- **Sync is manual.** Your Mac never needs to stay on; each sync sends only sessions
  that changed and catches up on everything since the last one.

## Repository

| Path | What it is |
| --- | --- |
| `packages/core` | Log parsing, time math, plan-limit windows, streaks, ingest schema (pure, unit tested) |
| `packages/cli` | `claude-usage` command: `login`, `sync`, `status` |
| `apps/web` | Next.js PWA, API, database schema and migrations |
| `docs/` | Design spec and implementation plan |
| `prototype/` | Throwaway clickable prototype (`python3 prototype/gen_data.py`) |

## Run it locally

Requires Node 26 and pnpm 11.

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local   # then set SESSION_SECRET: openssl rand -base64 32
pnpm --filter web dev                           # http://localhost:3000
```

Local development uses an embedded Postgres (PGlite) stored in `apps/web/.data/`.
On first visit you create the owner password, then add a passkey and a device token in Settings.

Tests:

```sh
pnpm test                                  # unit tests for core, cli and web
pnpm --filter web exec playwright test     # end-to-end smoke test (uses your installed Chrome)
```

## Install the CLI on your Mac

```sh
cd packages/cli && pnpm link --global
claude-usage login --url https://your-app.vercel.app   # paste the device token from Settings → Devices
claude-usage sync                                      # run whenever you want fresh numbers
claude-usage status
```

`login` offers to raise Claude Code's log retention (`cleanupPeriodDays`) to 365 days,
because Claude Code deletes session logs after 30 days by default. Anything you have
synced stays in the database permanently.

After changing the idle cutoff in Settings, run `claude-usage sync --full` to recompute past sessions.

## Deploy to Vercel

1. Push this repository to GitHub and import it in Vercel with **Root Directory** `apps/web`.
2. Add a Neon Postgres database from the Vercel Marketplace (Storage tab). It sets `DATABASE_URL`.
3. Set environment variables for Production:
   - `SESSION_SECRET`: `openssl rand -base64 32`
   - `WEBAUTHN_RP_ID`: your domain, e.g. `usage-overview.vercel.app`
   - `WEBAUTHN_ORIGIN`: `https://usage-overview.vercel.app`
4. Create the tables and seed prices once (and after any schema change):
   `DATABASE_URL=<neon url> pnpm --filter web db:migrate`
5. Open the app, create the owner password, add a passkey, create a device token,
   then run `claude-usage login` and `claude-usage sync` on your Mac.
6. On your phone, open the app in Safari or Chrome and use **Add to Home Screen**.
