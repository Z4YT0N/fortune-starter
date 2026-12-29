# Deploy to a server (VPS)

One server runs the app and its database in Docker, and nginx adds https. You need Docker with the compose plugin, git,
nginx, certbot and curl on the server, and a domain that points to it.

> The scripts in `deploy/` have not been run on a real server yet. `deploy/smoke-test.sh` runs all of them on a
> throw-away Docker machine: deploy, first owner, PDF, backup, restore, and going back from a broken version. CI runs it
> on every push. See that it passes before the first client depends on it.

## First time

```bash
git clone <your repository> /srv/my-app && cd /srv/my-app
cp deploy/env.example deploy/.env       # ports, database password, backup folder
cp .env.example deploy/app.env          # the app's own values
chmod 600 deploy/.env deploy/app.env
```

In `deploy/app.env`:

- `APP_URL` is the public https address.
- `AUTH_SECRET` is new for every project: `openssl rand -base64 48`.
- `DATABASE_URL=postgres://my_app:<a new password>@db:5432/my_app`. The first deploy creates this login.
- Remove `DATABASE_MIGRATION_URL`. The app refuses to start when it can see the database owner; Compose gives that login
  to the migration step only.
- Remove `STORAGE_DIR`, `CHROME_PATH` and the last section: the image sets the first two.
- Fill in e-mail. Nobody can be invited without it.

Then:

```bash
./deploy/deploy.sh
docker compose -f deploy/compose.yaml --profile tools run --rm tools node tools/create-admin.mjs
sudo cp deploy/nginx.conf /etc/nginx/sites-available/my-app   # change the name and the port
sudo ln -s /etc/nginx/sites-available/my-app /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d app.example.com
```

`docker compose` needs a tag; the scripts set it. By hand, run `export TAG=$(cat deploy/.current)` first.

## Every time

```bash
git pull && ./deploy/deploy.sh
```

It refuses to deploy uncommitted or outdated files, saves a backup, applies migrations, switches, and waits for
`/api/health`. When the new version does not become healthy, it starts the previous one again. The database keeps the new
migrations then, so write migrations that the previous version can live with: add first, remove in a later release.

## Look after it

- Backups every night, and a restore drill: [backup and restore](backup-restore.md).
- Watch `https://app.example.com/api/health` with a monitor such as Uptime Kuma. It answers 503 when the database is
  down.
- Logs are one JSON object per line: `docker compose -f deploy/compose.yaml logs -f app`. Each error page shows a code
  that finds its log line.
- Another project on the same server needs its own `COMPOSE_PROJECT_NAME`, `IMAGE`, `APP_PORT` and `DB_PORT`.
- Do not remove `127.0.0.1` from the ports in `compose.yaml`. Docker opens ports around the firewall.
