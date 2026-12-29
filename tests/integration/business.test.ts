import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Context, Organisation } from '@/core/context/context';
import type { DocumentInputValues } from '@/core/documents/input';
import { taxRates } from '@/core/documents/schema';
import { createDefaultTaxRates } from '@/core/documents/tax-rates';
import { listNumbering, saveNumberFormat } from '@/core/documents/numbering';
import { confirmFile, reserveFile } from '@/core/files/files';
import { files } from '@/core/files/schema';
import { fileStorage } from '@/core/integrations/storage';
import { moyasarPayments } from '@/core/integrations/payments/moyasar';
import { notifications } from '@/core/notifications/schema';
import { organisations } from '@/core/organisations/schema';
import { documentCounters } from '@/core/settings/schema';
import { todayIn } from '@/lib/dates';
import { products } from '@/modules/catalog/schema';
import { customers } from '@/modules/customers/schema';
import { invoiceInput } from '@/modules/invoicing/input';
import { openPaymentPage, syncPaymentPage } from '@/modules/invoicing/payments';
import { invoiceBalances, invoices, invoiceTaxes, paymentLinks, payments } from '@/modules/invoicing/schema';
import { draftCreditNote, issueInvoice, saveDraft } from '@/modules/invoicing/service';
import { quotationInput } from '@/modules/quotations/input';
import { quotations } from '@/modules/quotations/schema';
import { convertQuotation, quotationById, saveQuotation } from '@/modules/quotations/service';
import { reports } from '@/modules/reports/reports';
import { as, DENIED, expectCode, newMember, newOrg } from './helpers';

/** The services the screens call, against the real database. */

type Company = {
  userId: string;
  orgId: string;
  ctx: Context;
  customerId: string;
  rate: string;
  zero: string;
  document: (over?: Partial<DocumentInputValues>) => DocumentInputValues;
};

async function company(): Promise<Company> {
  const made = await newOrg();
  return as(made, async (tx) => {
    await createDefaultTaxRates(tx, made.orgId);
    const rates = await tx.select().from(taxRates);
    const [customer] = await tx
      .insert(customers)
      .values({
        orgId: made.orgId,
        type: 'business',
        name: 'عميل الاختبار',
        vatNumber: '310122393500003',
        buildingNo: '1234',
        street: 'شارع',
        district: 'حي',
        city: 'جدة',
        postalCode: '12211',
        country: 'SA'
      })
      .returning();
    const [org] = await tx.select().from(organisations).where(eq(organisations.id, made.orgId));
    const rate = rates.find((row) => row.isDefault)!.id;
    return {
      userId: made.userId,
      orgId: made.orgId,
      ctx: { org: org as Organisation, user: { id: made.userId, name: 'المالك', email: made.email, twoFactorEnabled: false } } as Context,
      customerId: customer.id,
      rate,
      zero: rates.find((row) => row.category === 'Z')!.id,
      document: (over = {}) => ({
        customerId: customer.id,
        currency: 'SAR',
        discountType: 'percent',
        discountValue: '0',
        reference: null,
        notes: null,
        terms: null,
        lines: [
          {
            productId: null,
            name: 'خدمة',
            nameEn: null,
            description: null,
            quantity: '2',
            unit: 'يوم',
            unitPrice: '100',
            discountPercent: '0',
            taxRateId: rate
          }
        ],
        ...over
      })
    };
  });
}
const invoice = (co: Company, over: Partial<DocumentInputValues> & { exchangeRate?: string } = {}) =>
  as(co, async (tx) => issueInvoice(tx, co.ctx, await saveDraft(tx, co.ctx, invoiceInput.parse({ exchangeRate: '1', ...co.document(over) }))));
const balance = async (co: Company, id: string) => (await as(co, (tx) => tx.select().from(invoiceBalances).where(eq(invoiceBalances.invoiceId, id))))[0];
const report = (co: Company, key: string, from: string, to: string) =>
  as(co, (tx) => reports.find((item) => item.key === key)!.load(tx, { from, to, ctx: { ...co.ctx, locale: 'ar' }, limit: 100 }));

let co: Company;
let today: string;
beforeAll(async () => {
  co = await company();
  today = todayIn('Asia/Riyadh');
});

describe('a credit note', () => {
  it('returns the VAT that was charged, not the rate the settings have today', async () => {
    const shop = await company();
    const original = await invoice(shop);
    await as(shop, (tx) => tx.update(taxRates).set({ rate: '20' }).where(eq(taxRates.id, shop.rate)));
    const note = await as(shop, async (tx) => {
      const id = await draftCreditNote(tx, shop.ctx, original.id);
      await tx.update(invoices).set({ creditReasonCode: 'returned', creditReason: 'إرجاع' }).where(eq(invoices.id, id));
      return issueInvoice(tx, shop.ctx, id);
    });
    expect([note.total, note.taxTotal]).toEqual([original.total, original.taxTotal]);
    expect(await balance(shop, original.id)).toMatchObject({ balance: 0, paymentStatus: 'credited' });
    // New documents do use the new rate.
    expect((await invoice(shop)).taxTotal).toBe(4000);
  });
});

describe('a quotation', () => {
  const quote = (over = {}) =>
    as(co, (tx) => saveQuotation(tx, co.ctx, quotationInput.parse({ ...co.document(), issueDate: today, validUntil: today, ...over })));

  it('becomes one invoice with the same figures, and only once it is accepted', async () => {
    const id = await quote({ discountValue: '10' });
    const convert = () => as(co, (tx) => convertQuotation(tx, co.ctx, id));
    await expectCode(convert(), 'quotation_not_accepted');
    await as(co, (tx) => tx.update(quotations).set({ status: 'accepted' }).where(eq(quotations.id, id)));
    const results = await Promise.allSettled([convert(), convert()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const saved = (await as(co, (tx) => quotationById(tx, id)))!;
    const [made] = await as(co, (tx) => tx.select().from(invoices).where(eq(invoices.id, saved.convertedInvoiceId!)));
    expect(made).toMatchObject({ status: 'draft', total: saved.total, taxTotal: saved.taxTotal, reference: saved.number });
    // While the invoice exists the quotation is closed. Deleting the draft opens it again.
    await expectCode(
      as(co, (tx) => tx.update(quotations).set({ status: 'draft' }).where(eq(quotations.id, id))),
      'quotation_locked'
    );
    await as(co, (tx) => tx.delete(invoices).where(eq(invoices.id, made.id)));
    expect((await as(co, (tx) => quotationById(tx, id)))!.convertedInvoiceId).toBeNull();
  });

  it('gets numbers in the format of the settings, and nobody can set the count', async () => {
    const shop = await company();
    await as(shop, (tx) => saveNumberFormat(tx, shop.orgId, { kind: 'quotation', prefix: 'FT-', withYear: false, padding: 3 }));
    const numbers = await as(shop, async (tx) => {
      const ids = [];
      for (let index = 0; index < 2; index++)
        ids.push(await saveQuotation(tx, shop.ctx, quotationInput.parse({ ...shop.document(), issueDate: today, validUntil: today })));
      return Promise.all(ids.map(async (id) => (await quotationById(tx, id))!.number));
    });
    expect(numbers).toEqual(['FT-001', 'FT-002']);
    expect((await as(shop, listNumbering)).find((item) => item.kind === 'quotation')).toMatchObject({ prefix: 'FT-', lastNumber: 2 });
    await expectCode(
      as(shop, (tx) => tx.insert(documentCounters).values({ orgId: shop.orgId, kind: 'invoice', prefix: 'X-', lastNumber: 500 })),
      DENIED
    );
    await expectCode(
      as(shop, (tx) => tx.update(documentCounters).set({ lastNumber: 0 })),
      DENIED
    );
  });
});

describe('reports', () => {
  it('agree with the invoices behind them, credit notes and other currencies included', async () => {
    const shop = await company();
    const line = shop.document().lines[0];
    await invoice(shop, { lines: [line, { ...line, taxRateId: shop.zero, unitPrice: '50' }] });
    await invoice(shop, { currency: 'USD', exchangeRate: '3.75', lines: [{ ...line, quantity: '1' }] });
    const last = await invoice(shop, { lines: [{ ...line, quantity: '1' }] });
    await as(shop, async (tx) => {
      const id = await draftCreditNote(tx, shop.ctx, last.id);
      await tx.update(invoices).set({ creditReason: 'إرجاع' }).where(eq(invoices.id, id));
      await issueInvoice(tx, shop.ctx, id);
    });
    const vat = await report(shop, 'vat', today, today);
    // 200 at 15%, 100 at 0%, 100 USD at 3.75, and 100 sold then returned. In halalas.
    expect(vat).toEqual([
      { category: 'S', rate: '15%', sales: 67_500, salesTax: 10_125, credits: -10_000, creditsTax: -1_500, net: 57_500, tax: 8_625 },
      { category: 'Z', rate: '0%', sales: 10_000, salesTax: 0, credits: 0, creditsTax: 0, net: 10_000, tax: 0 }
    ]);
    const [month] = await report(shop, 'sales', today, today);
    expect(month).toMatchObject({ documents: 3, net: 67_500, tax: 8_625, credits: -10_000 });
    const [customer] = await report(shop, 'customers', today, today);
    expect(customer).toMatchObject({ documents: 3, net: 67_500 });
    const [owed] = await report(shop, 'aging', today, today);
    expect(owed).toMatchObject({ current: 67_500 + 8_625, total: 67_500 + 8_625, older: 0 });
    const stored = await as(shop, (tx) => tx.select().from(invoiceTaxes));
    expect(stored).toHaveLength(5);
  });
});

describe('files', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const upload = (who: { userId: string; orgId: string }, request: Partial<Parameters<typeof reserveFile>[2]> = {}, content: Buffer = png) =>
    as(who, async (tx) => {
      const { id } = await reserveFile(tx, who, {
        scope: 'customers',
        entityId: co.customerId,
        name: 'photo.png',
        mimeType: 'image/png',
        size: content.length,
        ...request
      });
      const [row] = await tx.select().from(files).where(eq(files.id, id));
      await fileStorage().write(row.storageKey, content, row.mimeType);
      return confirmFile(tx, id);
    });

  it('are what they say they are', async () => {
    await expectCode(upload(co), 'no error');
    await expectCode(upload(co, {}, Buffer.from('<script>alert(1)</script>')), 'file_type');
    await expectCode(upload(co, { name: 'page.html', mimeType: 'text/html' }), 'file_type');
    await expectCode(upload(co, { name: 'photo.exe' }), 'file_type');
    await expectCode(upload(co, { size: 11 * 1024 * 1024 }), 'file_size');
    // Announced smaller than it is.
    await expectCode(upload(co, { size: 5 }), 'file_type');
  });

  it('follow the permissions of the record they belong to', async () => {
    const file = await upload(co);
    const seller = await newMember(co.orgId, ['customers.read']);
    const outsider = await newMember(co.orgId, ['products.read']);
    const stranger = await newOrg();
    const see = async (who: { userId: string; orgId: string }) => (await as(who, (tx) => tx.select().from(files).where(eq(files.id, file.id)))).length;
    expect([await see(seller), await see(outsider), await see(stranger)]).toEqual([1, 0, 0]);
    await expectCode(upload(seller), DENIED);
    expect(await as(seller, (tx) => tx.delete(files).where(eq(files.id, file.id)).returning())).toEqual([]);
  });
});

describe('online payment', () => {
  // Stands in for Moyasar: the same addresses and answers as its documentation, on this machine.
  let server: Server;
  const pages = new Map<
    string,
    { status: string; amount: number; currency: string; payments: { id: string; status: string; amount: number; currency: string }[] }
  >();
  const requests: { method?: string; authorization?: string; body: Record<string, unknown> }[] = [];
  beforeAll(async () => {
    server = createServer(async (request, response) => {
      let text = '';
      for await (const chunk of request) text += String(chunk);
      requests.push({ method: request.method, authorization: request.headers.authorization, body: text ? JSON.parse(text) : {} });
      if (request.method === 'POST') {
        const id = randomUUID();
        const { amount, currency } = JSON.parse(text);
        pages.set(id, { status: 'initiated', amount, currency, payments: [] });
        response.end(JSON.stringify({ id, status: 'initiated', url: `https://pay.example/${id}` }));
      } else {
        const id = request.url!.split('/').at(-1)!;
        response.end(JSON.stringify({ id, url: '', ...pages.get(id) }));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_test_x');
    const { env } = await import('@/config/env');
    Object.assign(env(), { PAYMENTS_DRIVER: 'moyasar', MOYASAR_SECRET_KEY: 'sk_test_x' });
    const gateway = moyasarPayments(`http://127.0.0.1:${port}/v1`);
    const integration = await import('@/core/integrations/payments');
    vi.spyOn(integration, 'paymentGateway').mockReturnValue(gateway);
  });
  afterAll(() => {
    vi.restoreAllMocks();
    server.close();
  });

  const open = async (id: string) => {
    await as(co, (tx) => openPaymentPage(tx, co.ctx, id));
    const [link] = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.invoiceId, id)));
    return link;
  };
  const pay = (ref: string, amount: number) => {
    const page = pages.get(ref)!;
    page.status = 'paid';
    page.payments.push({ id: randomUUID(), status: 'paid', amount, currency: page.currency });
  };

  it('asks for the balance in halalas, with our key, and reuses an open page', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    expect(requests.at(-1)).toMatchObject({
      method: 'POST',
      authorization: `Basic ${Buffer.from('sk_test_x:').toString('base64')}`,
      body: { amount: total, currency: 'SAR', callback_url: `http://localhost:3000/api/webhooks/payments/${co.orgId}/${link.id}` }
    });
    const before = requests.length;
    expect(await as(co, (tx) => openPaymentPage(tx, co.ctx, id))).toBe(link.url);
    expect(requests.length).toBe(before);
  });

  it('believes the gateway, never the message: a false alarm records nothing, a real one is recorded once', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    await syncPaymentPage(co.orgId, link.id);
    expect(await balance(co, id)).toMatchObject({ balance: total, paymentStatus: 'unpaid' });
    pay(link.gatewayRef, total);
    await Promise.all([syncPaymentPage(co.orgId, link.id), syncPaymentPage(co.orgId, link.id), syncPaymentPage(co.orgId, link.id)]);
    await syncPaymentPage(co.orgId, link.id);
    expect(await as(co, (tx) => tx.select().from(payments).where(eq(payments.invoiceId, id)))).toHaveLength(1);
    expect(await balance(co, id)).toMatchObject({ balance: 0, paymentStatus: 'paid' });
  });

  it('tells a person when the money does not fit the invoice any more', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: total, currency: 'SAR', method: 'cash', paidOn: today }));
    pay(link.gatewayRef, total);
    await syncPaymentPage(co.orgId, link.id);
    expect(await as(co, (tx) => tx.select().from(payments).where(eq(payments.invoiceId, id)))).toHaveLength(1);
    const told = await as(co, (tx) => tx.select().from(notifications).where(eq(notifications.type, 'payment_unmatched')));
    expect(told).toHaveLength(1);
    expect(told[0].href).toBe(`/invoices/${id}`);
  });

  it('cannot be started or confirmed through another organisation', async () => {
    const { id } = await invoice(co);
    const link = await open(id);
    pay(link.gatewayRef, link.amount);
    const stranger = await newOrg();
    await syncPaymentPage(stranger.orgId, link.id);
    expect(await balance(co, id)).toMatchObject({ paymentStatus: 'unpaid' });
  });
});

it('a product in use cannot disappear under a document', async () => {
  const [product] = await as(co, (tx) =>
    tx.insert(products).values({ orgId: co.orgId, kind: 'product', name: 'صنف', unit: 'قطعة', unitPrice: '10', taxRateId: co.rate }).returning()
  );
  await invoice(co, { lines: [{ ...co.document().lines[0], productId: product.id }] });
  // Either no right to delete products at all, or refused by the foreign key. The row stays.
  await as(co, (tx) => tx.delete(products).where(eq(products.id, product.id))).catch(() => {});
  expect(await as(co, (tx) => tx.select().from(products).where(eq(products.id, product.id)))).toHaveLength(1);
});
