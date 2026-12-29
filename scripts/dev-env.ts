/** Loads `.env`, writing a working one for development on first use. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const secret = (bytes: number) => randomBytes(bytes).toString('base64url');

export function loadEnv(options: { create?: boolean } = {}) {
  const file = path.join(root, '.env');
  if (!existsSync(file)) {
    // Tests and servers give the values directly.
    if (process.env.DATABASE_URL && process.env.DATABASE_MIGRATION_URL) return;
    if (!options.create) {
      console.error('There is no .env file. Run `pnpm dev` once, or copy .env.example to .env.');
      process.exit(1);
    }
    const port = process.env.LOCAL_POSTGRES_PORT ?? '54329';
    const values: Record<string, string> = {
      AUTH_SECRET: secret(48),
      DATABASE_URL: `postgres://app_dev:${secret(12)}@127.0.0.1:${port}/app_dev`,
      DATABASE_MIGRATION_URL: `postgres://postgres:postgres@127.0.0.1:${port}/app_dev`,
      LOCAL_POSTGRES: 'true',
      LOCAL_POSTGRES_PORT: port,
      SEED_PASSWORD: `demo-${secret(6)}`
    };
    const text = readFileSync(path.join(root, '.env.example'), 'utf8')
      .replace(
        '# Copy to `.env` for a server. For development `pnpm dev` writes `.env` by itself.',
        '# Written by `pnpm dev` for this machine only. Never commit it.'
      )
      .replace(/^([A-Z_]+)=.*$/gm, (line, key) => (key in values ? `${key}=${values[key]}` : line));
    writeFileSync(file, text);
    console.log('Wrote .env for local development.');
  }
  // Values already set in the environment win, as they do in Next.js.
  process.loadEnvFile(file);
}
