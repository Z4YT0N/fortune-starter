import type { Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lastMessage, launch, person, type Person } from './browser';

let browser: Browser;
let user: Person;
beforeAll(async () => {
  browser = await launch();
  user = await person(browser);
  await user.signIn('accountant@ofoq.example');
  await user.at('/');
});
afterAll(() => browser?.close());

const amountOf = async (locator: string) => (await user.page.locator(locator).waitHandle()).evaluate((node) => node.textContent);

describe('from customer to cash', () => {
  it('adds a customer, invoices them, takes payments and credits the rest', async () => {
    await user.open('/customers/new');
    await user.fill('الاسم *', 'مؤسسة التجربة الواضحة');
    await user.fill('البريد الإلكتروني', 'clear@customer.example');
    await user.page.locator('form button[type=submit]').click();
    await user.at(/^\/customers\/[0-9a-f-]{36}$/);
    const customer = new URL(user.page.url()).pathname.split('/').at(-1);

    await user.open(`/invoices/new?customer=${customer}`);
    await user.fill('البند', 'استشارة');
    await user.fill('الكمية', '3');
    await user.fill('سعر الوحدة', '333.33');
    await user.see('1,149.99');
    await user.page.locator('form button[type=submit]').click();
    await user.at(/^\/invoices\/[0-9a-f-]{36}$/);

    // A business without its details cannot be invoiced: the reason names what is missing.
    await user.press('إصدار الفاتورة');
    await user.page.locator('[role=alertdialog] button:last-of-type').click();
    await user.see('أكمل بيانات العميل قبل الإصدار');
    const invoice = new URL(user.page.url()).pathname;
    await user.open(`/customers/${customer}/edit`);
    for (const [label, value] of [
      ['الرقم الضريبي', '310122393500003'],
      ['رقم المبنى', '1234'],
      ['الشارع', 'شارع العليا'],
      ['الحي', 'العليا'],
      ['المدينة', 'الرياض'],
      ['الرمز البريدي', '12211']
    ])
      await user.fill(label, value);
    await user.page.locator('form button[type=submit]').click();
    await user.at(`/customers/${customer}`);
    await user.open(invoice);
    await user.press('إصدار الفاتورة');
    await user.page.locator('[role=alertdialog] button:last-of-type').click();
    await user.see('صدر المستند برقم');
    expect(await amountOf('h1')).toMatch(/^INV-\d{4}-00075$/);

    // Its PDF is a PDF.
    const pdf = await user.page.evaluate(async () => {
      const link = document.querySelector<HTMLAnchorElement>('a[href*="/api/documents/invoice/"]')!;
      const response = await fetch(link.href);
      return { status: response.status, start: (await response.text()).slice(0, 5) };
    });
    expect(pdf).toEqual({ status: 200, start: '%PDF-' });

    await user.press('تسجيل دفعة');
    await user.page.locator('[role=dialog] input[name=amount]').fill('500');
    await user.page.locator('[role=dialog] button[type=submit]').click();
    await user.see('مدفوعة جزئيًا');
    await user.see('649.99');
  });

  it('refuses a payment above what is due', async () => {
    await user.press('تسجيل دفعة');
    await user.page.locator('[role=dialog] input[name=amount]').fill('650');
    await user.page.locator('[role=dialog] button[type=submit]').click();
    await user.see('المبلغ أكبر من المتبقي على الفاتورة');
    await user.page.keyboard.press('Escape');
  });
});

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

  it('sends an invoice by e-mail with the PDF attached', async () => {
    await user.open('/invoices?q=التجربة');
    await user.page.locator('tbody a').click();
    await user.at(/^\/invoices\/[0-9a-f-]{36}$/);
    await user.press('المزيد');
    await user.press('إرسال بالبريد الإلكتروني', 'menuitem');
    const message = await lastMessage('clear@customer.example');
    expect(message.attachments?.[0].filename).toMatch(/^INV-.*\.pdf$/);
    expect(message.attachments![0].size).toBeGreaterThan(20_000);
    // The link in the message works without an account, and only as it was sent.
    const link = message.text.match(/https?:\/\/\S+/)![0];
    const file = await fetch(link);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect((await fetch(`${link.slice(0, -3)}abc`)).status).toBe(404);
    expect(user.problems).toEqual([]);
  });
});
