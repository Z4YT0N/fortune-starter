import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_URL, RELEASE } from './global-setup';

describe('the release', () => {
  it('carries no environment file of the machine that built it', () => {
    expect(readdirSync(RELEASE).filter((name) => name.startsWith('.env'))).toEqual([]);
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
    for (const address of ['/', '/invoices', '/settings/organisation', '/team', '/audit']) expect(await status(address), address).toBe(307);
    for (const address of ['/api/search?q=a', '/api/export/customers', '/api/reports/vat', '/api/notifications', '/api/pickers/customers?q=a']) {
      expect(await status(address), address).toBe(401);
    }
    expect(await status('/api/cron/jobs')).toBe(403);
    expect(await status('/api/share/not-a-token')).toBe(404);
    // Messages of the local drivers hold sign-in links: the page exists in development only.
    expect(await status('/dev/outbox')).toBe(404);
  });
});
