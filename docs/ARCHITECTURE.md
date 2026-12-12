# Architecture

```
┌──────────────────────────── apps/desktop (Tauri 2) ────────────────────────────┐
│  React UI (pages, charts, forms)  ──uses──►  DataProvider interface           │
│                                              ├─ SqlStore + Tauri SQLite driver │  Local mode
│                                              └─ RemoteDataProvider (fetch)  ───┼──► SUBZERO server
│  Rust shell: window, tray, single instance, keyring, autostart, plugins        │
└────────────────────────────────────────────────────────────────────────────────┘
┌──────────── apps/server (Node + Hono) ────────────┐
│  REST /api/v1  → auth → SqlStore(userId)          │ ──► PostgreSQL (or SQLite)
│  hourly scheduler: payments, reminders, e-mail    │
│  serves the same React build as a web UI          │
└───────────────────────────────────────────────────┘
          ▲ both use packages/core
```

## packages/core – one implementation of the business logic

| Module | Responsibility |
| --- | --- |
| `types.ts` | Domain types + Zod schemas (the trust boundary for every write) |
| `dates.ts` | Calendar-date math on UTC day numbers (no DST or time-zone drift) |
| `billing.ts` | Interval → monthly cost, charge dates (month-end clamping from the anchor), pause/cancel |
| `stats.ts` | Totals, categories, providers, 12-month history and forecast |
| `savings.ts` | Unused (user-rated), possible overlaps, sourced cheaper alternatives, realized savings, what-if |
| `reminders.ts` | Which reminder is due today, with a stable dedupe key; German/English texts |
| `sql.ts` | Driver contract, portable migrations |
| `sql-store.ts` | `SqlStore`: the `DataProvider` over any SQL driver, always scoped by user id |
| `remote.ts` | `ApiClient` + `RemoteDataProvider`, URL normalization, insecure-HTTP detection |
| `catalog.ts` | Provider catalog and search |

Because the same `SqlStore` runs on the desktop (SQLite via `tauri-plugin-sql`) and on the server
(PostgreSQL via `pg`, or SQLite via `node:sqlite`), there is no second implementation to drift.
SQL is written once with `$1` placeholders and portable types; the SQLite drivers rewrite them to `?1`.
Tests run every store test against SQLite **and** real PostgreSQL (PGlite).

## Key decisions

- **Money** as integer cents; monthly equivalents stay unrounded until display.
- **Billing dates** derive from one anchor date: `anchor + k × interval`, clamped to the month end, so
  Jan 31 → Feb 28/29 → Mar 31, and Feb 29 yearly plans bill Feb 28 in non-leap years.
- **Payments** are booked when they fall due (`syncPayments`, idempotent with a `booked_until` marker and a
  unique `(subscription, date)` key), using the price valid on that day from the price history. A payment
  the user deletes is not re-created.
- **Pause / resume**: pausing stops billing from the pause date; resuming restarts the schedule on the resume
  date. No charges are invented for the paused period.
- **Reminders**: only the closest configured offset fires per event; a unique `(user, key)` index makes
  generation idempotent across restarts, processes and devices.
- **Mode switching** never deletes data: the source is exported, the target gets a previewed *merge*
  import, then both are compared (`verifyTransfer`).
- **Local database** at `%APPDATA%\SUBZERO\subzero.db`, outside the install directory. Before any schema
  migration the app writes `subzero-before-update-<date>.db` next to it. Replace-imports also back up first.
- **Notifications with the window closed**: closing the window hides it to the tray; the webview keeps
  running the scheduler (every 30 min and on focus). Optional autostart launches it minimized at login.
- **Web version**: the desktop UI has browser fallbacks (downloads, file input, Web Notifications), so the
  server serves the same build as a web app in server mode.

## Update concept

- Installers (NSIS `.exe`, `.msi`) upgrade in place; the database lives in `%APPDATA%` and is never touched.
- Migrations are append-only and run on start, after an automatic backup.
- Releases are built by `.github/workflows/release.yml` from tags. In-app auto-update can be added with
  `tauri-plugin-updater`; it needs a signing key pair, so it is not enabled by default.
