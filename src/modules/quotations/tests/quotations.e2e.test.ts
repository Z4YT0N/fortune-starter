import type { Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch, person } from '@tests/e2e/browser';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('from quotation to online payment', () => {
  it('converts an accepted quotation, sends the invoice and records the money that arrives', async () => {
    const seller = await person(browser);
    await seller.signIn('owner@ofoq.example');
    await seller.at('/');
    await seller.open('/quotations?state=sent');
    await seller.page.locator('tbody a').click();
    await seller.at(/^\/quotations\/[0-9a-f-]{36}$/);
    await seller.press('تسجيل القبول');
    await seller.press('تحويل إلى فاتورة');
    await seller.at(/^\/invoices\/[0-9a-f-]{36}$/);
    await seller.press('إصدار الفاتورة');
    await seller.page.locator('[role=alertdialog] button:last-of-type').click();
    await seller.see('صدر المستند برقم');
    const invoice = new URL(seller.page.url()).pathname.split('/').at(-1);

    // The link the customer receives.
    await seller.page.evaluate(() => {
      navigator.clipboard.writeText = async (text: string) => void document.body.setAttribute('data-copied', text);
    });
    await seller.press('المزيد');
    await seller.press('رابط الدفع', 'menuitem');
    const link = await seller.page.waitForFunction(() => document.body.getAttribute('data-copied'));
    const customer = await person(browser);
    await customer.open((await link.jsonValue())!);
    await customer.page.locator('form button').click();
    await customer.see('شكرًا لك');
    await seller.open(`/invoices/${invoice}`);
    await seller.see('مدفوعة');
    expect(await seller.text()).toMatch(/RV-\d{4}-\d{5}/);
    await customer.close();
    await seller.close();
  });
});
