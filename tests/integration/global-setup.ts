import type { TestProject } from 'vitest/node';
import pg from 'pg';
import { startLocalPostgres } from '../../scripts/local-postgres';
import { runMigrations } from '../../scripts/migrate';

declare module 'vitest' {
  interface ProvidedContext {
    ownerUrl: string;
    appUrl: string;
  }
}

/** A fresh database per run. CI passes its own server in TEST_POSTGRES_URL; otherwise one is started. */
export default async function setup(project: TestProject) {
  const database = `test_${process.pid}`;
  let stop = async () => {};
  let ownerUrl = process.env.TEST_POSTGRES_URL;
  if (ownerUrl) {
    const admin = new pg.Client({ connectionString: ownerUrl });
    await admin.connect();
    await admin.query(`create database ${database}`);
    await admin.end();
    const url = new URL(ownerUrl);
    url.pathname = `/${database}`;
    ownerUrl = url.toString();
  } else {
    const server = await startLocalPostgres({ dir: '.data/test-postgres', port: 54331, database });
    ownerUrl = server.ownerUrl;
    stop = server.stop;
  }

  const appUrl = new URL(ownerUrl);
  appUrl.username = 'app_test';
  appUrl.password = 'app_test';
  try {
    await runMigrations(ownerUrl, appUrl.toString());
  } catch (error) {
    await stop();
    throw error;
  }
  project.provide('ownerUrl', ownerUrl);
  project.provide('appUrl', appUrl.toString());

  return async () => {
    const admin = new URL(ownerUrl);
    admin.pathname = '/postgres';
    const client = new pg.Client({ connectionString: admin.toString() });
    await client.connect();
    await client.query(`drop database if exists ${database} with (force)`);
    await client.end();
    await stop();
  };
}
