/**
 * Applies migrations as the database owner, then makes sure the restricted login the app uses exists.
 * Safe to run on every deploy. Returns how many migrations were new.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import pg from 'pg';

export async function runMigrations(ownerUrl: string, appUrl: string, folder = path.resolve(import.meta.dirname, '../drizzle')) {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    // One deploy at a time.
    await client.query('select pg_advisory_lock(7203115)');
    const before = await appliedCount(client);
    await migrate(drizzle(client), { migrationsFolder: folder });
    await ensureAppLogin(client, appUrl);
    return (await appliedCount(client)) - before;
  } finally {
    await client.end();
  }
}

async function appliedCount(client: pg.Client) {
  const { rows } = await client.query<{ found: string | null }>(`select to_regclass('drizzle.__drizzle_migrations') as found`);
  return rows[0].found ? Number((await client.query<{ n: string }>('select count(*) as n from drizzle.__drizzle_migrations')).rows[0].n) : 0;
}

async function ensureAppLogin(client: pg.Client, appUrl: string) {
  const url = new URL(appUrl);
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const { rows } = await client.query<{ owner: string; db: string; exists: boolean }>(
    'select current_user as owner, current_database() as db, exists (select 1 from pg_roles where rolname = $1) as exists',
    [user]
  );
  const { owner, db, exists } = rows[0];
  if (user === owner) throw new Error('DATABASE_URL and DATABASE_MIGRATION_URL must use different database users.');

  const name = client.escapeIdentifier(user);
  const database = client.escapeIdentifier(db);
  if (!exists) await client.query(`create role ${name} login nosuperuser nobypassrls nocreatedb nocreaterole`);
  await client.query(`alter role ${name} with login password ${client.escapeLiteral(password)}`);
  await client.query(`grant app_user to ${name}`);
  // Projects that share a server must not reach each other's database.
  await client.query(`revoke connect, temporary on database ${database} from public`);
  await client.query(`grant connect on database ${database} to ${name}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { DATABASE_URL, DATABASE_MIGRATION_URL } = process.env;
  if (!DATABASE_URL || !DATABASE_MIGRATION_URL) {
    console.error('Set DATABASE_URL and DATABASE_MIGRATION_URL (see .env.example).');
    process.exit(1);
  }
  const count = await runMigrations(DATABASE_MIGRATION_URL, DATABASE_URL);
  console.log(`Database is up to date. New migrations applied: ${count}.`);
}
