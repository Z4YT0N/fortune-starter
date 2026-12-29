import type { Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch, person, type Person } from './browser';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const PAGES = [
  '/',
  '/customers',
  '/customers/new',
  '/products',
  '/products/new',
  '/quotations',
  '/quotations/new',
  '/invoices',
  '/invoices/new',
  '/payments',
  '/reports',
  '/team',
  '/team/roles',
  '/settings/organisation',
  '/settings/documents',
  '/settings/taxes',
  '/settings/quotations',
  '/settings/invoicing',
  '/account',
  '/audit',
  '/jobs'
];

/** Every screen, in both languages and at both sizes: it opens, fits, and the browser reports no error. */
describe.each([
  { locale: 'ar' as const, width: 1360 },
  { locale: 'ar' as const, width: 390 },
  { locale: 'en' as const, width: 1360 },
  { locale: 'en' as const, width: 390 }
])('screens in $locale at $width pixels', ({ locale, width }) => {
  let user: Person;
  beforeAll(async () => {
    user = await person(browser, { width, locale: 'ar' });
    await user.signIn('owner@ofoq.example');
    await user.at('/');
    await user.page.browserContext().setCookie({ name: 'locale', value: locale, domain: 'localhost', path: '/' });
  });
  afterAll(() => user?.close());

  const check = async (address: string) => {
    expect(await user.open(address), address).toBe(200);
    const page = await user.page.evaluate(() => ({
      direction: document.documentElement.dir,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      heading: document.querySelectorAll('h1').length,
      // An untranslated text shows its key, for example `invoicing.states.draft`.
      keys: document.body.innerText.match(/\b[a-z]+\.[a-zA-Z_]+\.[a-zA-Z_.]+\b/g)?.filter((key) => !key.includes('example')) ?? []
    }));
    expect({ address, ...page }).toMatchObject({ address, direction: locale === 'ar' ? 'rtl' : 'ltr', keys: [] });
    expect(page.overflow, `${address} is wider than the screen`).toBeLessThanOrEqual(0);
  };

  it.each(PAGES)('%s', check);

  it('details of the first customer, product, quotation and invoice', async () => {
    for (const list of ['/customers', '/products', '/quotations', '/invoices']) {
      await user.open(list);
      const first = await user.page.$$eval(
        'main a[href]',
        (links, start) => links.map((link) => link.getAttribute('href')!).find((href) => new RegExp(`^${start}/[0-9a-f-]{36}$`).test(href)),
        list
      );
      await check(first!);
    }
  });

  it('reports no error in the browser', () => {
    expect(user.problems).toEqual([]);
  });
});
