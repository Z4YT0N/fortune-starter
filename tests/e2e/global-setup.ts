import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { startLocalPostgres } from '../../scripts/local-postgres';

const PORT = 3199;
export const APP_URL = `http://localhost:${PORT}`;
export const RELEASE = path.resolve('.next/standalone');
export const PASSWORD = 'e2e-password-1';

/**
 * Tests the release folder that `pnpm build` made, the same one a server runs, with its own database and
 * the demo company in it.
 */
export default async function setup(project: TestProject) {
  if (!existsSync(path.join(RELEASE, 'server.js'))) throw new Error('Run `pnpm build` first: these tests use the production build.');
  const database = `e2e_${process.pid}`;
  let owner = process.env.TEST_POSTGRES_URL;
  let stopDatabase = async () => {};
  if (!owner) {
    const server = await startLocalPostgres({ dir: '.data/test-postgres', port: 54331, database: 'postgres' });
    owner = server.ownerUrl;
    stopDatabase = server.stop;
  }
  project.provide('ownerUrl', owner);
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: owner });
    await client.connect();
    await client.query(sql).finally(() => client.end());
  };
  await admin(`create database ${database}`);
  let server: ChildProcess | undefined;
  const stop = async () => {
    const running = server?.exitCode === null ? server : undefined;
    const closed = new Promise((resolve) => running?.once('exit', resolve));
    if (running?.kill()) await closed;
    await admin(`drop database if exists ${database} with (force)`);
    await stopDatabase();
    // Test messages must not travel with the release.
    rmSync(path.join(RELEASE, '.data'), { recursive: true, force: true });
  };
  try {
    server = await startServer(owner, database);
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}

async function startServer(owner: string, database: string) {
  const ownerUrl = new URL(owner);
  ownerUrl.pathname = `/${database}`;
  const appUrl = new URL(ownerUrl);
  appUrl.username = 'app_e2e';
  appUrl.password = 'app_e2e';

  const data = path.resolve('.data/e2e');
  rmSync(data, { recursive: true, force: true });
  rmSync(path.join(RELEASE, '.data'), { recursive: true, force: true });
  mkdirSync(data, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_MIGRATION_URL: undefined,
    NODE_ENV: 'production',
    APP_URL,
    PORT: String(PORT),
    HOSTNAME: '127.0.0.1',
    AUTH_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
    DATABASE_URL: appUrl.toString(),
    ALLOW_LOCAL_DRIVERS: 'true',
    EMAIL_DRIVER: 'local',
    WHATSAPP_DRIVER: 'local',
    PAYMENTS_DRIVER: 'local',
    STORAGE_DRIVER: 'local',
    STORAGE_DIR: path.join(data, 'files'),
    JOBS: 'inline',
    LOG_LEVEL: 'warn'
  };
  const run = (args: string[], options: { cwd?: string; env: NodeJS.ProcessEnv }) =>
    execFileSync(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'], ...options });
  // Only the tools get the owner's login, as on a server.
  const toolsEnv = { ...env, DATABASE_MIGRATION_URL: ownerUrl.toString() };
  run(['tools/migrate.mjs'], { cwd: RELEASE, env: toolsEnv });
  run(['node_modules/tsx/dist/cli.mjs', '--tsconfig', 'tsconfig.scripts.json', 'scripts/seed.ts'], {
    env: { ...toolsEnv, NODE_ENV: 'test', SEED_PASSWORD: PASSWORD }
  });

  const log = createWriteStream(path.join(data, 'server.log'));
  const server = spawn(process.execPath, ['server.js'], { cwd: RELEASE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.pipe(log);
  server.stderr.pipe(log);
  for (let attempt = 0; ; attempt++) {
    const healthy = await fetch(`${APP_URL}/api/health`).then(
      (response) => response.ok,
      () => false
    );
    if (healthy) return server;
    if (attempt > 60 || server.exitCode !== null) {
      server.kill();
      throw new Error(`The server did not start. See ${path.join(data, 'server.log')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
