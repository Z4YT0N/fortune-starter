#!/usr/bin/env bash
# Saves the database and the uploaded files, checks the result, and copies it off this server.
# Run it from cron every night; deploy.sh runs it before each migration.
. "$(dirname "$0")/lib.sh"
umask 077
stamp=$(date '+%Y%m%d-%H%M%S')
target="$BACKUP_DIR/$stamp"
mkdir -p "$target"
trap 'rc=$?; if [ $rc -ne 0 ]; then echo "BACKUP FAILED ($rc)" >&2; rm -rf "$target"; fi' EXIT

pg pg_dump -U postgres -d "$DATABASE" --format=custom --compress=6 > "$target/database.dump"
# A dump that cannot be listed cannot be restored.
tables=$(pg pg_restore --list < "$target/database.dump" | grep -c 'TABLE DATA')
[ "$tables" -gt 5 ] || { echo "the dump holds only $tables tables" >&2; exit 1; }

# Files kept in S3 are not here; protect that bucket with versioning.
compose run --rm --no-deps -T --entrypoint tar tools -C /data -cz files > "$target/files.tar.gz"
gzip -t "$target/files.tar.gz"
(cd "$target" && sha256sum database.dump files.tar.gz > SHA256SUMS)

if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$target" "$BACKUP_REMOTE/$stamp" --quiet
else
  echo "WARNING: BACKUP_REMOTE is empty. This backup is on the same server as the data." >&2
fi
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +"${BACKUP_DAYS:-14}" -exec rm -rf {} +
date '+%F %T' > "$BACKUP_DIR/last-success"
say "saved $target ($(du -sh "$target" | cut -f1), $tables tables)"
