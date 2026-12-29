import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every way into the app goes through a wrapper that checks who is asking. This test reads the source, so
 * a page, route or action that forgets it fails here and not in production.
 */
const root = path.resolve('src');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file));
const source = (file: string) => readFileSync(path.join(root, file), 'utf8');

/** The auth library checks its own requests. */
const OWN_CHECKS = ['app/api/auth/[...all]/route.ts'];

describe('entry points', () => {
  it.each(files.filter((file) => /^app\/.*page\.tsx$/.test(file)))('%s is made with definePage or definePublicPage', (file) => {
    expect(source(file)).toMatch(/export default (definePage\(\s*\{ permission: |definePublicPage\(\s*\{ because: ')/);
    // Pages of the app itself are never public.
    if (file.startsWith('app/(app)/')) expect(source(file)).not.toContain('definePublicPage');
  });

  it.each(files.filter((file) => /^app\/.*route\.ts$/.test(file) && !OWN_CHECKS.includes(file)))('%s is made with defineRoute or definePublicRoute', (file) => {
    const handlers = [...source(file).matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)(.*)/g)];
    expect(handlers.length).toBeGreaterThan(0);
    for (const [, , rest] of handlers) expect(rest).toMatch(/^ = (defineRoute\(\{ permission: |definePublicRoute\(\{ because: ')/);
  });

  it.each(files.filter((file) => /^['"]use server['"]/.test(source(file))))('%s exports only wrapped actions', (file) => {
    const exports = [...source(file).matchAll(/^export (.*)/gm)].map((match) => match[1]).filter((line) => !line.startsWith('type '));
    expect(exports.length).toBeGreaterThan(0);
    for (const line of exports) expect(line).toMatch(/^const \w+ = (defineAction|defineLongAction|definePublicAction)\(/);
  });

  it('has no other server action, except the button of the pretend payment page', () => {
    const inline = files.filter((file) => /^\s+['"]use server['"]/m.test(source(file)));
    expect(inline.filter((file) => file !== 'app/dev/pay/[ref]/page.tsx')).toEqual([]);
  });

  it('never builds HTML or SQL from raw text (rls.ts writes policy names, at build time)', () => {
    expect(files.filter((file) => source(file).includes('dangerouslySetInnerHTML'))).toEqual([]);
    expect(files.filter((file) => /sql\.raw\(/.test(source(file)))).toEqual(['core/db/rls.ts']);
  });
});
