# Self-hosting the SUBZERO server

The server is optional. It lets several devices (desktop apps and browsers) share one set of
subscriptions. It runs anywhere Docker or Node.js runs: Linux servers, Windows Server, Synology/QNAP NAS,
a Raspberry Pi, a home server or a VPS. No proprietary cloud is involved.

## 1. Install with Docker Compose (recommended)

```bash
mkdir subzero && cd subzero
curl -fsSLO https://raw.githubusercontent.com/Lennartdev0/subzero/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/Lennartdev0/subzero/main/.env.example -o .env
# edit .env: set POSTGRES_PASSWORD, ADMIN_USERNAME, ADMIN_PASSWORD (min. 10 characters)
docker compose up -d
```

The image `ghcr.io/lennartdev0/subzero` is public (amd64 and arm64); no registry account is needed. To build
it yourself instead, clone the repository and run `docker compose up -d --build`.

This starts two containers with restart-on-failure and health checks:

| Service | What | Data |
| --- | --- | --- |
| `subzero` | API + web UI on port 3000 | none (stateless) |
| `db` | PostgreSQL 17 | volume `subzero-db` |

Check it: `curl http://<server-ip>:3000/api/v1/health`. Then open the desktop app → **Server Mode** →
URL `http://<server-ip>`, port `3000`, and sign in with the admin account. The same UI also runs in any
browser at `http://<server-ip>:3000`.

### Synology / NAS

Use **Container Manager → Project → Create**, point it at the folder with `docker-compose.yml` and your
`.env`. Or run the image alone with SQLite (below) if you prefer one container.

## 2. Without Docker (Node.js 22.13+)

```bash
npm ci
npm run build -w @subzero/server
npx vite build apps/desktop                    # optional: web UI
cd apps/server
ADMIN_USERNAME=admin ADMIN_PASSWORD='a long password' WEB_DIR=../desktop/dist node dist/server.js
```

Without `DATABASE_URL` the server stores everything in a SQLite file (`SQLITE_PATH`, default
`./data/subzero.db`). With `DATABASE_URL=postgres://…` it uses PostgreSQL. On Windows Server, run the
same command as a service (e.g. with NSSM or the Task Scheduler "at startup").

## Configuration

All settings are environment variables (see [`.env.example`](../.env.example)):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Listen address |
| `DATABASE_URL` | – | PostgreSQL connection string; empty = SQLite |
| `SQLITE_PATH` | `./data/subzero.db` | SQLite file when no `DATABASE_URL` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | – | Creates the first admin if there are no users |
| `ALLOW_REGISTRATION` | `false` | Allow self-registration from the app |
| `TRUST_PROXY` | `false` | Use `X-Forwarded-For` (only behind your own reverse proxy) |
| `TZ` | system | Time zone for server-side reminders |
| `WEB_DIR` | `../web` | Folder with the built web UI; served at `/` if present |
| `SMTP_*` | – | Optional e-mail reminders |

To change the port with Docker, set `SUBZERO_PORT` in `.env` (e.g. `8080`) and use that port in the app.

## User management

Users can only ever see their own data. Manage accounts with the CLI inside the container:

```bash
docker compose exec subzero node server.js user list
docker compose exec subzero node server.js user add alice 'a long password'          # normal user
docker compose exec subzero node server.js user add bob 'another password' --admin   # admin
docker compose exec subzero node server.js user passwd alice 'new long password'      # also signs out all devices
docker compose exec subzero node server.js user delete alice                          # deletes the user AND their data
```

Admins can also use the API: `GET/POST /api/v1/admin/users`, `DELETE /api/v1/admin/users/:id`.
Alternatively set `ALLOW_REGISTRATION=true` so people create accounts from the app (turn it off again afterwards).

## HTTPS and reverse proxy

Inside your home network plain HTTP works (the app shows a mild hint). **Over the internet always use HTTPS**
— the app shows a clear warning otherwise. Easiest with [Caddy](https://caddyserver.com) (automatic Let's Encrypt):

```caddyfile
subzero.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name subzero.example.com;
    ssl_certificate     /etc/letsencrypt/live/subzero.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/subzero.example.com/privkey.pem;
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Set `TRUST_PROXY=true` behind a proxy, and bind the container to localhost only
(`"127.0.0.1:3000:3000"` in `docker-compose.yml`). In the app, enter `https://subzero.example.com` and leave the port empty.

Prefer not to expose anything? Use a VPN such as WireGuard or Tailscale and connect to the server's VPN address.

## Firewall

SUBZERO never opens ports on your router (no UPnP). Open only what you need:

```bash
# LAN only (example: 192.168.178.0/24)
sudo ufw allow from 192.168.178.0/24 to any port 3000 proto tcp
# Public via reverse proxy: open 80/443, keep 3000 closed
sudo ufw allow 80,443/tcp
```

## Backups

PostgreSQL:

```bash
docker compose exec -T db pg_dump -U subzero subzero | gzip > subzero-$(date +%F).sql.gz
# restore into an empty database
gunzip -c subzero-2026-12-01.sql.gz | docker compose exec -T db psql -U subzero subzero
```

SQLite: stop the server and copy the file, or `sqlite3 data/subzero.db ".backup backup.db"` while running.

Each user can additionally export their own data as JSON in **Settings → Privacy & data**.

## Updates

```bash
docker compose pull && docker compose up -d
```

`SUBZERO_TAG` in `.env` chooses the version: `latest` (newest release), a number like `1.0.1`, or `edge`
(newest development build, for testing). Built from source? Use `git pull` and `docker compose up -d --build`.

Database migrations run automatically on start and only ever add to the schema. Back up first anyway.
Clients check the server's API version and show "Incompatible server version" instead of misbehaving.

## Reminders

The server books due payments and creates reminders for every user once an hour. Desktop apps in server
mode show them as Windows notifications; with SMTP configured, users who enable e-mail reminders in the app
get an e-mail. Each reminder exists once per user (unique key), so several devices never duplicate it.
