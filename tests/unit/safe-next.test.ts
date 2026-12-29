import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/safe-next';

describe('the page to open after sign-in', () => {
  it('keeps paths inside the app', () => {
    expect(safeNext('/invoices?state=draft#top')).toBe('/invoices?state=draft#top');
    expect(safeNext('/invite/abc')).toBe('/invite/abc');
  });
  it.each([
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\r\\evil.example',
    '/.//evil.example',
    '/x/..//evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    ' //evil.example',
    '',
    null,
    undefined
  ])('refuses %j', (value) => {
    const next = safeNext(value);
    expect(new URL(next, 'https://app.example').origin).toBe('https://app.example');
    expect(next).toBe('/');
  });
});
