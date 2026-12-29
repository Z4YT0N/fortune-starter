#!/usr/bin/env bash
# Deploys this folder on a throw-away Docker machine and proves that it works: used by CI.
# It creates deploy/.env and deploy/app.env, so it refuses to run where they exist.
set -euo pipefail
cd "$(dirname "$0")"
[ ! -e .env ] && [ ! -e app.env ] || { echo "This looks like a real server. Not running." >&2; exit 1; }
cat > .env <<ENV
COMPOSE_PROJECT_NAME=smoke
IMAGE=smoke
DATABASE=smoke
POSTGRES_PASSWORD=smoke-owner
APP_PORT=3300
DB_PORT=5433
BACKUP_DIR=$(mktemp -d)
ENV
cat > app.env <<ENV
APP_URL=http://localhost:3300
AUTH_SECRET=$(openssl rand -base64 48)
DATABASE_URL=postgres://smoke:smoke-app@db:5432/smoke
ALLOW_LOCAL_DRIVERS=true
ENV
set -a; . ./.env; set +a
compose() { TAG=$(cat .current) docker compose -f compose.yaml "$@"; }

ALLOW_DIRTY=yes ./deploy.sh
compose run --rm --no-deps -e ADMIN_PASSWORD=smoke-password-1 tools node tools/create-admin.mjs --name Owner --email owner@example.test --org "Smoke Co"

sign_in() {
  curl -fsS -c cookies -H 'content-type: application/json' -H 'origin: http://localhost:3300' \
    -d '{"email":"owner@example.test","password":"smoke-password-1"}' http://localhost:3300/api/auth/sign-in/email >/dev/null
  curl -fsS -b cookies http://localhost:3300/team | grep -q owner@example.test
}
sign_in && echo "signed in"
compose exec -T app printenv | grep -q MIGRATION && { echo "the app knows the database owner" >&2; exit 1; } || echo "the app does not know the owner"

# PDF inside the container: the program and its fonts are there.
compose exec -T app node -e "
  const { execFileSync } = require('node:child_process');
  execFileSync(process.env.CHROME_PATH, ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--print-to-pdf=/tmp/x.pdf', 'data:text/html,ok']);
  if (require('node:fs').readFileSync('/tmp/x.pdf').subarray(0, 5).toString() !== '%PDF-') process.exit(1);"
echo "pdf ok"

./backup.sh
backup=$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d | sort | tail -1)
./restore.sh "$backup" && { echo "restore overwrote a live database" >&2; exit 1; } || echo "a live database is refused"
./restore.sh "$backup" --into smoke_drill

# The real thing: the server is gone, a new one starts from the backup.
compose down --volumes
./restore.sh "$backup"
compose up -d --no-deps app
for _ in $(seq 1 30); do curl -fsS -o /dev/null http://localhost:3300/api/health && break; sleep 2; done
sign_in && echo "signed in after the restore"

# A version that cannot start goes back by itself, and the data is still there.
good=$(cat .current)
echo 'export function register() { throw new Error("broken on purpose"); }' > ../src/instrumentation.ts
git -c user.name=ci -c user.email=ci@example.test commit -qam 'broken on purpose'
if ALLOW_DIRTY=yes ./deploy.sh; then echo "a broken version was accepted" >&2; exit 1; fi
[ "$(cat .current)" = "$good" ] && sign_in && echo "went back to $good"
