/** `pnpm dev`: database, migrations and the web server, in one command. */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { loadEnv } from './dev-env.ts';
import { startLocalPostgres } from './local-postgres.ts';
import { runMigrations } from './migrate.ts';

loadEnv({ create: true });
// Links and the origin check must know the real address, so the port of APP_URL is the port of the server.
const flag = process.argv.indexOf('--port');
if (flag > 0) process.env.APP_URL = `http://localhost:${process.argv[flag + 1]}`;
const port = new URL(process.env.APP_URL!).port || '3000';
const { DATABASE_URL, DATABASE_MIGRATION_URL, LOCAL_POSTGRES, LOCAL_POSTGRES_PORT } = process.env;

let stopDatabase = async () => {};
if (LOCAL_POSTGRES === 'true') {
  const database = new URL(DATABASE_MIGRATION_URL!).pathname.slice(1);
  const server = await startLocalPostgres({ dir: '.data/postgres', port: Number(LOCAL_POSTGRES_PORT), database });
  stopDatabase = server.stop;
}
try {
  const count = await runMigrations(DATABASE_MIGRATION_URL!, DATABASE_URL!);
  if (count) console.log(`Applied ${count} new migration${count === 1 ? '' : 's'}.`);
} catch (error) {
  await stopDatabase();
  // `pnpm kit init` and `pnpm db:baseline` rebuild the migrations; a database from before does not fit them.
  if (LOCAL_POSTGRES === 'true')
    console.error('\nThe migrations could not be applied to the local database. If it holds only test data, delete the folder .data and start again.\n');
  throw error;
}

if (process.argv.includes('--database-only')) {
  console.log(`Database is running: ${DATABASE_MIGRATION_URL}\nPress Ctrl+C to stop it.`);
  process.on('SIGINT', () => void stopDatabase().then(() => process.exit(0)));
  setInterval(() => {}, 1 << 30);
} else {
  const next = path.resolve('node_modules/next/dist/bin/next');
  const web = spawn(process.execPath, [next, 'dev', ...(flag > 0 ? [] : ['--port', port]), ...process.argv.slice(2)], { stdio: 'inherit' });
  const stop = () => web.kill('SIGINT');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  web.on('exit', (code) => void stopDatabase().then(() => process.exit(code ?? 0)));
}
