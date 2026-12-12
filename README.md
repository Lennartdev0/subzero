# SUBZERO

**Your subscriptions. Under control.**

*No subscriptions to manage your subscriptions.*

SUBZERO is an open-source subscription manager for Windows. It tracks what you pay for, when the next charge is due, what it costs per month and year, and where you could save. Use it fully offline on one PC (Local Mode) or run your own server for several devices and users (Server Mode). No account at a third party, no telemetry, no ads.

![Dashboard](docs/screenshots/dashboard.png)

## Features

- **Dashboard**: monthly and yearly spend, active subscriptions, savings potential, this month's spend, 12-month history of booked payments, categories, upcoming charges, recent activity, 14-day timeline.
- **Subscriptions**: add, edit, pause, resume, cancel and delete. Provider search with logos, custom logo upload, grid and list views, filters (category, status, interval), sorting and search (`Ctrl+K`, `Ctrl+N` to add).
- **Billing that gets dates right**: weekly, monthly, quarterly, half-yearly, yearly or custom intervals. Month ends (31 Jan → 28/29 Feb → 31 Mar), leap years, time zones and DST are handled. Money is stored as integer cents. Price changes keep a history, so past payments keep the price that applied then.
- **Smart Calendar**: month, week and list views with totals per period.
- **Notifications**: reminders per subscription (e.g. 3 and 1 days before), trial-end and yearly-renewal reminders, Windows notifications, optional e-mail (server mode). Each reminder is sent once.
- **Smart Savings**: unused subscriptions, overlapping services, cheaper alternatives (only with a sourced price), a savings overview and a "what if I cancel" simulator.
- **Statistics**: spend by category, provider and month, forecast and most expensive subscriptions.
- **Settings**: language (Deutsch, English), currency, country, theme (dark/light), autostart, notifications, privacy, export/import (JSON), database backup and restore, account and password (server mode).
- **Connection manager**: switch between Local and Server Mode at any time. Data transfer always shows a preview first and never deletes anything automatically.

### What SUBZERO does not do

- It does not invent prices. The built-in provider catalog contains names, plans, logos and cancel links, but **no prices**: you enter what you pay. A price used for comparisons needs a source and a date ([docs/PROVIDERS.md](docs/PROVIDERS.md)).
- It does not connect to your bank and never stores card data.
- It sends nothing anywhere unless you connect it to your own server.

## Installation (Windows)

1. Download `SUBZERO_x.y.z_x64-setup.exe` (or the `.msi`) from the [Releases](../../releases) page.
2. Run it. The installer installs per user and needs no admin rights. WebView2 is installed automatically if it is missing.
3. Start SUBZERO from the Start menu and choose a mode.

![Onboarding](docs/screenshots/onboarding.png)

Closing the window keeps SUBZERO in the tray, so reminders still arrive. Use **Quit** in the tray menu to exit.

## Local Mode

- Data lives in `%APPDATA%\SUBZERO\subzero.db` (SQLite). Uninstalling the app does not delete it.
- No registration, no network, works offline.
- Before each database update SUBZERO writes a copy (`subzero-before-update-….db`) next to it. Settings → Privacy offers manual backups and restore.

## Server Mode

Run the SUBZERO server on a PC, NAS or VPS in your network and connect each desktop app (or a browser) to it. The server keeps users strictly apart, so a household can share one server.

### Quick start (Docker)

No configuration file, no passwords to invent up front. On the server:

```bash
mkdir subzero && cd subzero
curl -fsSLO https://raw.githubusercontent.com/Lennartdev0/subzero/main/docker-compose.yml
docker compose up -d
docker compose logs subzero
```

The log shows a **setup code** like `7KQ2-M9XD`. Open `http://<server-ip>:3000` in a browser, enter the code and choose the user name and password of your admin account. Done. The code only works until the first account exists.

Without Compose, one command does the same:

```bash
docker run -d --name subzero --restart unless-stopped -p 3000:3000 -v subzero-data:/app/data ghcr.io/lennartdev0/subzero
```

Docker downloads the ready-made image (`ghcr.io/lennartdev0/subzero`, amd64 and arm64); no account is needed. Your data is a SQLite database in the `subzero-data` volume. To update later:

```bash
docker compose pull && docker compose up -d
```

Optional settings (port, time zone, e-mail reminders, image version `SUBZERO_TAG`) go in a `.env` file next to `docker-compose.yml`; see [.env.example](.env.example). Larger installations can use PostgreSQL with [docker-compose.postgres.yml](docker-compose.postgres.yml).

In the desktop app pick **Server Mode**, enter the address and port, test and connect. The same address also serves the web UI in a browser. More accounts: **Settings → Account → Manage users**.

Details (NAS, running without Docker, HTTPS with a reverse proxy, firewall, backups, updates, managing users): [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `SUBZERO_PORT` | `3000` | Port on the host |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | – | Only for `docker-compose.postgres.yml` |
| `DATABASE_URL` | – | PostgreSQL URL without compose |
| `SQLITE_PATH` | – | Use a SQLite file instead of PostgreSQL |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | – | Optional: first admin without the setup code |
| `ALLOW_REGISTRATION` | `false` | Let anyone who reaches the server sign up |
| `TRUST_PROXY` | `false` | Only behind a reverse proxy |
| `TZ` | `Europe/Berlin` | Time zone for reminders |
| `SMTP_*` | – | Optional e-mail reminders |

### Security notes

- Passwords are hashed with scrypt; sessions use random tokens stored only as SHA-256 hashes. In the desktop app the token is kept in the Windows Credential Manager.
- Login and API calls are rate limited, all input is validated.
- The app warns when you connect over plain HTTP to an address outside your local network. Use HTTPS (reverse proxy) for anything reachable from the internet. SUBZERO never opens ports via UPnP.
- See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## Development

Requirements: Node.js ≥ 22.13, Rust (stable) with the MSVC toolchain, WebView2 (part of Windows 11).

```powershell
npm install
```

| Command | What it does |
| --- | --- |
| `npm run tauri dev` | Desktop app with hot reload |
| `npm run dev` | Frontend only in the browser (server mode only, no Tauri APIs) |
| `npm run dev:server` | Builds and starts the server (reads `.env`) |
| `npm test` | Unit and API tests (SQLite and PostgreSQL via PGlite) |
| `npm run typecheck` | TypeScript for all packages |
| `npm run lint` | ESLint |
| `npm run build` | Web UI and server bundle |
| `npm run build:windows` | Windows installers (NSIS `.exe` and `.msi`) in `apps/desktop/src-tauri/target/release/bundle/` |

### Project layout

```
packages/core     shared logic: billing, statistics, savings, reminders, SQL store, API client
apps/server       Node.js REST API (Hono), PostgreSQL or SQLite, Dockerfile
apps/desktop      React + Vite UI and the Tauri 2 shell (src-tauri)
docs/             architecture, self-hosting, provider data
```

The same SQL store runs on SQLite (desktop) and PostgreSQL (server), so both modes behave the same. More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## FAQ

**Why doesn't SUBZERO show the current Netflix price?**
Prices change often and differ by country. SUBZERO only shows prices with a source and date, and you always enter your own price.

**Can I move my data from Local to Server Mode?**
Yes: Settings → Connection. You see a preview of what will be copied; nothing is deleted on either side.

**Where are my reminders when the app is closed?**
In Local Mode SUBZERO checks while it runs (also in the tray; enable autostart in Settings). In Server Mode the server checks every hour and can send e-mails.

**Does it work on macOS or Linux?**
The code is cross-platform, but only Windows builds are tested and released for now.

**Can I add a language?**
Yes. Add a dictionary in `apps/desktop/src/lib/i18n.ts` and the language code in `packages/core/src/types.ts`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

Bug reports, provider data and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first.

## License

[MIT](LICENSE). Brand logos come from [Simple Icons](https://simpleicons.org) (CC0); trademarks belong to their owners. See [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md).
