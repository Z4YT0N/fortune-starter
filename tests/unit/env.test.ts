import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const production = {
  NODE_ENV: 'production',
  APP_URL: 'https://app.example.com/',
  AUTH_SECRET: 'x'.repeat(48),
  DATABASE_URL: 'postgres://app:x@db/app',
  EMAIL_DRIVER: 'smtp',
  SMTP_URL: 'smtps://u:p@mail.example.com',
  PAYMENTS_DRIVER: 'none',
  STORAGE_DIR: '/data/files'
};

describe('the environment of a server', () => {
  const before = { ...process.env };
  beforeEach(() => {
    vi.resetModules();
    process.env = {} as NodeJS.ProcessEnv;
  });
  afterEach(() => {
    process.env = before;
  });
  const read = async (values: Record<string, string>) => {
    Object.assign(process.env, production, values);
    const { env } = await import('@/config/env');
    return env();
  };

  it('is accepted when it is complete', async () => {
    expect(await read({})).toMatchObject({ APP_URL: 'https://app.example.com', JOBS: 'inline' });
  });

  it.each([
    ['the database owner', { DATABASE_MIGRATION_URL: 'postgres://postgres:x@db/app' }, 'DATABASE_MIGRATION_URL'],
    ['a short secret', { AUTH_SECRET: 'short' }, 'AUTH_SECRET'],
    ['e-mail that only writes to a folder', { EMAIL_DRIVER: 'local' }, 'EMAIL_DRIVER'],
    ['payments without money', { PAYMENTS_DRIVER: 'local' }, 'PAYMENTS_DRIVER'],
    ['files inside the release', { STORAGE_DIR: '.data/files' }, 'STORAGE_DIR'],
    ['a payment provider without its key', { PAYMENTS_DRIVER: 'moyasar' }, 'MOYASAR_SECRET_KEY'],
    ['cron jobs without a secret', { JOBS: 'cron' }, 'CRON_SECRET']
  ])('stops the server when it holds %s', async (_, values, name) => {
    await expect(read(values as unknown as Record<string, string>)).rejects.toThrow(name);
  });
});
