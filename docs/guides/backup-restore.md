# Backup and restore

`deploy/backup.sh` saves the database and the uploaded files, checks both, and copies them to `BACKUP_REMOTE` with rclone.
A backup on the same server is lost together with the server, so set `BACKUP_REMOTE`.

```cron
# /etc/cron.d/my-app
0 3 * * * root /srv/my-app/deploy/backup.sh >> /var/log/my-app-backup.log 2>&1
```

`last-success` in the backup folder holds the time of the last good backup. Alert when it is older than a day.

## Drill, once a month

```bash
./deploy/restore.sh /var/backups/my_app/20260101-030000 --into my_app_drill
docker compose -f deploy/compose.yaml exec db psql -U postgres -d my_app_drill -c 'select count(*) from invoices'
docker compose -f deploy/compose.yaml exec db dropdb -U postgres my_app_drill
```

## After a disaster

On a new server follow the [deploy guide](deploy-vps.md) up to the first deploy, but run the restore before you create an
owner. `restore.sh` works on an empty database only and refuses any other, so drop and create the database first if the
deploy already filled it.

Keep `deploy/app.env` in a password manager. The backup does not contain it, and without `AUTH_SECRET` everybody has to
set up two-factor sign-in again.

**Check the numbers.** The script prints the last number of each kind of document. Invoices issued after the backup are
gone from the database, but customers have them. Do not issue anything until you know the highest number that left the
building. If there is a gap, enter the missing documents again in the same order, and record what happened.

## On Vercel or a hosted database

Use the provider's point-in-time recovery, and keep a copy of your own:
`pg_dump --format=custom "$DATABASE_MIGRATION_URL" > backup.dump`. A dump does not contain database roles. Create
`app_user` first (`create role app_user nologin`), restore, then run `pnpm db:migrate`.
