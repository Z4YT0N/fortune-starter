# Shared by the scripts in this folder.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
[ -f .env ] || { echo "deploy/.env is missing. Copy env.example and fill it in." >&2; exit 1; }
[ -f app.env ] || { echo "deploy/app.env is missing. Start from ../.env.example." >&2; exit 1; }
set -a; . ./.env; set +a
# Compose needs a tag even when it only talks to the database.
export TAG="${TAG:-$(cat .current 2>/dev/null || echo none)}"
say() { printf '%s  %s\n' "$(date '+%F %T')" "$*"; }
compose() { docker compose -f compose.yaml "$@"; }
# Runs a Postgres program inside the database container, so its version always matches the server's.
pg() { compose exec -T db "$@"; }
