import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { describe, expect, inject, it } from 'vitest';
import { APP_URL, RELEASE } from './global-setup';

describe('the release', () => {
  it('carries no environment file of the machine that built it', () => {
    expect(readdirSync(RELEASE).filter((name) => name.startsWith('.env'))).toEqual([]);
  });

  it('brings tools that prepare an empty database and make its first owner', async () => {
    const name = `tools_${process.pid}`;
    const owner = new URL(inject('ownerUrl'));
    const admin = new pg.Client({ connectionString: owner.toString() });
    await admin.connect();
    await admin.query(`create database ${name}`);
    try {
      owner.pathname = `/${name}`;
      const app = new URL(owner);
      app.username = app.password = 'app_tools';
      const env = {
        ...process.env,
        NODE_ENV: 'production' as const,
        APP_URL,
        AUTH_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
        ALLOW_LOCAL_DRIVERS: 'true',
        STORAGE_DIR: path.resolve('.data/e2e/files'),
        DATABASE_MIGRATION_URL: owner.toString(),
        DATABASE_URL: app.toString(),
        ADMIN_PASSWORD: 'first-password-1'
      };
      const run = async (tool: string, ...args: string[]) =>
        (await promisify(execFile)(process.execPath, [`tools/${tool}.mjs`, ...args], { cwd: RELEASE, env })).stdout;
      const person = (email: string) => ['--name', 'Owner', '--email', email];
      expect(await run('migrate')).toContain('up to date');
      expect(await run('create-admin', ...person('first@example.test'), '--org', 'Company')).toContain('Done.');
      // With a company in place it is the way back in: a link, never another account.
      expect(await run('create-admin', ...person('second@example.test'))).toContain(`${APP_URL}/invite/`);
    } finally {
      await admin.query(`drop database ${name} with (force)`);
      await admin.end();
    }
  });

  it('sends its security headers, with a new script nonce every time', async () => {
    const [one, two] = await Promise.all([fetch(`${APP_URL}/sign-in`), fetch(`${APP_URL}/sign-in`)]);
    const nonce = (response: Response) => response.headers.get('content-security-policy')?.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce(one)).toBeTruthy();
    expect(nonce(one)).not.toBe(nonce(two));
    expect(one.headers.get('content-security-policy')).not.toContain('unsafe-eval');
    expect(one.headers.get('x-content-type-options')).toBe('nosniff');
    expect(one.headers.get('x-powered-by')).toBeNull();
  });

  it('answers nothing private without a session', async () => {
    const status = async (address: string, init?: RequestInit) => (await fetch(APP_URL + address, { redirect: 'manual', ...init })).status;
    for (const address of ['/', '/settings/organisation', '/team', '/audit', '/account']) expect(await status(address), address).toBe(307);
    for (const address of ['/api/search?q=a', '/api/export/audit', '/api/notifications', '/api/files/00000000-0000-4000-8000-000000000000']) {
      expect(await status(address), address).toBe(401);
    }
    expect(await status('/api/cron/jobs')).toBe(403);
    expect(await status('/api/share/not-a-token')).toBe(404);
    // Messages of the local drivers hold sign-in links: the page exists in development only.
    expect(await status('/dev/outbox')).toBe(404);
  });
});
