#!/usr/bin/env bash
# Brings a backup back into an EMPTY database, on this server or a new one.
#   ./deploy/restore.sh /var/backups/my_app/20260101-030000
#   ./deploy/restore.sh <backup> --into my_app_drill       a drill beside the live database; files untouched
. "$(dirname "$0")/lib.sh"
from=${1:?which backup folder?}
into=$DATABASE
[ "${2:-}" = --into ] && into=${3:?which database?}
from=$(cd "$from" && pwd)
(cd "$from" && sha256sum --check --quiet SHA256SUMS)

compose up -d --wait db
sql() { pg psql -U postgres -v ON_ERROR_STOP=1 -At "$@"; }
[ "$(sql -d postgres -c "select count(*) from pg_database where datname = '$into'")" = 1 ] || sql -d postgres -c "create database \"$into\"" >/dev/null
[ "$(sql -d "$into" -c "select count(*) from pg_tables where schemaname = 'public'")" = 0 ] || {
  echo "The database $into is not empty. Nothing was changed. Drop it yourself if you are sure, or use --into." >&2
  exit 1
}

# Roles belong to the server, not to the database, so a dump does not contain them.
sql -d "$into" -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'app_user') then create role app_user nologin; end if; end \$\$" >/dev/null
pg pg_restore -U postgres -d "$into" --exit-on-error --single-transaction < "$from/database.dump"

if [ "$into" = "$DATABASE" ]; then
  compose run --rm --no-deps -T --entrypoint tar tools -C /data -xz < "$from/files.tar.gz"
  # Creates the app's login again and applies migrations newer than the backup.
  compose run --rm --no-deps tools node tools/migrate.mjs
fi

unprotected=$(sql -d "$into" -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")
[ "$unprotected" = 0 ] || { echo "$unprotected tables came back without row-level security" >&2; exit 1; }
say "restored into $into"
echo
echo "Last numbers in this backup. Compare them with the documents your customers already received: a document"
echo "issued after the backup is missing here, and its number would be given out a second time."
sql -d "$into" -F '  ' -c "select o.name, c.kind, c.prefix, c.last_number from document_counters c join organisations o on o.id = c.org_id where c.kind <> 'tax_document' order by 1, 2" || true
