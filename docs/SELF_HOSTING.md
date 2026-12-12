# Self-hosting the SUBZERO server

The server is optional. It lets several devices (desktop apps and browsers) share one set of
subscriptions. It runs anywhere Docker or Node.js runs: Linux servers, Windows Server, Synology/QNAP NAS,
a Raspberry Pi, a home server or a VPS. No proprietary cloud is involved.

## 1. Install with Docker (recommended)

```bash
mkdir subzero && cd subzero
curl -fsSLO https://raw.githubusercontent.com/Lennartdev0/subzero/main/docker-compose.yml
docker compose up -d
docker compose logs subzero   # shows the one-time setup code
```

Open `http://<server-ip>:3000`, enter the setup code and create the administrator. No `.env` and no
database password are needed: the data is a SQLite database in the volume `subzero-data`. The setup code
changes on every start and stops working once the first account exists. Prefer to create the admin from
the configuration? Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` before the first start.

One command without Compose:

```bash
docker run -d --name subzero --restart unless-stopped -p 3000:3000 -v subzero-data:/app/data ghcr.io/lennartdev0/subzero
```

The image `ghcr.io/lennartdev0/subzero` is public (amd64 and arm64); no registry account is needed. To build
it yourself instead, clone the repository and run `docker compose up -d --build`.

Then open the desktop app → **Server Mode** → URL `http://<server-ip>`, port `3000`, and sign in. The same
UI also runs in any browser at `http://<server-ip>:3000`. Further accounts: **Settings → Account → Manage users**.

### PostgreSQL (optional)

SQLite is plenty for a household or a small team. For a larger installation use
`docker-compose.postgres.yml` (SUBZERO + PostgreSQL 17, volume `subzero-db`):

```bash
curl -fsSLO https://raw.githubusercontent.com/Lennartdev0/subzero/main/docker-compose.postgres.yml
curl -fsSL https://raw.githubusercontent.com/Lennartdev0/subzero/main/.env.example -o .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
docker compose -f docker-compose.postgres.yml up -d
```

PostgreSQL keeps the password it was created with. Changing `POSTGRES_PASSWORD` in `.env` later makes
the login fail ("password authentication failed"). To change it, set the same new value in both places:

```bash
NEWPW=$(openssl rand -hex 24)
docker compose -f docker-compose.postgres.yml exec db psql -U subzero -d subzero -c "ALTER USER subzero WITH PASSWORD '$NEWPW';"
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$NEWPW/" .env && unset NEWPW
docker compose -f docker-compose.postgres.yml up -d --force-recreate
```

### Synology / NAS

Use **Container Manager → Project → Create** and point it at the folder with `docker-compose.yml`.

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

Docker with SQLite (the default): stop the container briefly and copy the data folder out of it.

```bash
docker compose stop subzero
docker compose cp subzero:/app/data ./subzero-backup-$(date +%F)
docker compose start subzero
```

PostgreSQL (`docker-compose.postgres.yml`):

```bash
docker compose -f docker-compose.postgres.yml exec -T db pg_dump -U subzero subzero | gzip > subzero-$(date +%F).sql.gz
# restore into an empty database
gunzip -c subzero-2026-12-01.sql.gz | docker compose -f docker-compose.postgres.yml exec -T db psql -U subzero subzero
```

SQLite without Docker: stop the server and copy the file, or `sqlite3 data/subzero.db ".backup backup.db"` while running.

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
