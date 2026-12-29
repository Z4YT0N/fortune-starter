#!/usr/bin/env bash
# Puts the current commit online: build, back up, migrate, switch, check, and go back if it is not healthy.
#   ./deploy/deploy.sh            deploys what this folder has checked out
. "$(dirname "$0")/lib.sh"

# A deploy from an old or edited folder is how fixes get lost.
if [ "${ALLOW_DIRTY:-}" != yes ]; then
  [ -z "$(git status --porcelain)" ] || { echo "There are changes that are not committed. Deploy a commit." >&2; exit 1; }
  if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
    git fetch --quiet
    [ -z "$(git log --oneline 'HEAD..@{u}')" ] || { echo "This folder is behind $(git rev-parse --abbrev-ref '@{u}'). Pull first." >&2; exit 1; }
  fi
fi

previous=$(cat .current 2>/dev/null || true)
TAG=$(git rev-parse --short=12 HEAD); export TAG
say "building $IMAGE:$TAG"
docker build --pull -t "$IMAGE:$TAG" ..

compose up -d --wait db
if [ -n "$previous" ]; then ./backup.sh; fi

say "migrating"
compose run --rm --no-deps tools node tools/migrate.mjs

healthy() {
  for _ in $(seq 1 40); do
    curl -fsS -m 3 -o /dev/null "http://127.0.0.1:${APP_PORT:-3000}/api/health" && return 0
    sleep 2
  done
  return 1
}

say "switching ${previous:-nothing} to $TAG"
compose up -d --no-deps app
if healthy; then
  echo "$TAG" > .current
  say "online: $TAG"
  # Keep this version and the one before it.
  docker images "$IMAGE" --format '{{.Tag}}' | grep -vxF -e "$TAG" -e "${previous:-$TAG}" | xargs -r -I{} docker rmi "$IMAGE:{}" >/dev/null 2>&1 || true
else
  compose logs --tail 60 app >&2
  if [ -n "$previous" ]; then
    say "NOT HEALTHY. Going back to $previous"
    TAG=$previous compose up -d --no-deps app
    healthy && say "the previous version is online again. The database keeps the new migrations." || say "the previous version is not healthy either"
  fi
  exit 1
fi
