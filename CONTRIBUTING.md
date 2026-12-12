# Contributing to SUBZERO

Thanks for helping! SUBZERO is free and stays free: no paywalls, no premium tier, no tracking.

## Setup

Requirements: Node.js 22.13+ (24 recommended), Rust stable, and on Windows the
"Desktop development with C++" workload of Visual Studio Build Tools plus WebView2 (preinstalled on Windows 10/11).

```bash
npm install
npm test               # core + server tests (SQLite and real PostgreSQL via PGlite)
npm run lint
npm run typecheck
```

Run things:

```bash
npm run tauri dev      # desktop app with hot reload (local + server mode)
npm run dev            # same UI in the browser (server mode only)
npm run dev:server     # API server with a SQLite file in ./data
```

## Project layout

```
packages/core     shared logic: types, billing dates, stats, savings, reminders,
                  SQL store (SQLite + PostgreSQL), REST client — tested
apps/server       Node REST API (Hono), auth, scheduler, e-mail — tested
apps/desktop      React UI + Tauri 2 shell (Rust: tray, keyring, plugins)
docs/             architecture, self-hosting, provider data
```

Business logic belongs in `packages/core`, never in a page component. Both data
modes (local SQLite and remote API) implement the same `DataProvider` interface.

## Rules of thumb

- **Money** is an integer in minor units (cents). Round only when formatting.
- **Dates** are calendar strings (`YYYY-MM-DD`); use the helpers in `dates.ts`. Never `new Date(...)` arithmetic for billing.
- **Never delete or overwrite user data silently.** Show a preview or a confirmation.
- **No invented data.** Catalog prices need a public source URL and a check date (see [docs/PROVIDERS.md](docs/PROVIDERS.md)).
- **Every UI string** exists in German and English (`apps/desktop/src/lib/i18n.ts`).
- **Schema changes** are new entries in `CORE_MIGRATIONS` (never edit an applied migration). The desktop app backs up the database before migrating.
- Add a test for new logic in `packages/core/test` or `apps/server/test`.

## Pull requests

Keep them focused, describe what and why, and fill in the PR checklist. CI runs lint,
typecheck, tests, a Docker build with PostgreSQL, and a Windows installer build.
