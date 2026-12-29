/**
 * A real Postgres for development and tests, without Docker or an installed server. The binaries come
 * from the `embedded-postgres` package; data lives in `.data/postgres`.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, rmSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import pg from 'pg';

const OWNER = { user: 'postgres', password: 'postgres' };

export const isListening = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1', timeout: 1000 });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => (socket.destroy(), resolve(false)));
  });

/** Starts the server, or joins one that is already running on the port. Returns a stop function. */
export async function startLocalPostgres(options: { dir: string; port: number; database: string; fresh?: boolean }) {
  const dir = path.resolve(options.dir);
  // Windows programs cannot open paths over 260 characters, and Postgres then fails with a misleading error.
  if (process.platform === 'win32' && process.cwd().length > 90) {
    throw new Error(
      `The path of this project is too long for Postgres on Windows: ${process.cwd()}\nMove it to a folder with a shorter path, such as C:\\work\\my-project.`
    );
  }
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    port: options.port,
    ...OWNER,
    persistent: true,
    // UTF-8 whatever the machine's own locale is: the data is Arabic.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
    onError: (message) => {
      if (/FATAL|PANIC/.test(String(message))) console.error(String(message));
    }
  });

  const alreadyRunning = await isListening(options.port);
  if (!alreadyRunning) {
    if (options.fresh) rmSync(dir, { recursive: true, force: true });
    if (!existsSync(path.join(dir, 'PG_VERSION'))) await server.initialise();
    await server.start();
  }

  const client = new pg.Client({ ...OWNER, host: '127.0.0.1', port: options.port, database: 'postgres', connectionTimeoutMillis: 15_000 });
  await client.connect().catch((error: Error) => {
    throw new Error(
      `Port ${options.port} is in use, but it does not answer as the local Postgres (${error.message}). Stop what uses the port, or choose another one.`
    );
  });
  const found = await client.query('select 1 from pg_database where datname = $1', [options.database]);
  if (!found.rowCount) await client.query(`create database ${client.escapeIdentifier(options.database)}`);
  await client.end();

  return {
    ownerUrl: `postgres://${OWNER.user}:${OWNER.password}@127.0.0.1:${options.port}/${options.database}`,
    stop: async () => {
      if (!alreadyRunning) await server.stop();
    }
  };
}
