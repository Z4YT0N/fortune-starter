import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { taxRates } from '@/core/documents/schema';
import { moyasarPayments } from '@/core/integrations/payments/moyasar';
import { notifications } from '@/core/notifications/schema';
import { todayIn } from '@/lib/dates';
import { as, DENIED, expectCode, newOrg } from '@tests/integration/helpers';
import { products } from '../../catalog/schema';
import { openPaymentPage, syncPaymentPage } from '../payments';
import { invoiceBalances, invoiceLines, invoices, invoiceTaxes, paymentLinks, payments } from '../schema';
import { draftCreditNote, issueInvoice } from '../service';
import { balance, company, invoice, type Company } from './company';

/** The services the screens call, against the real database. */
let co: Company;
const today = todayIn('Asia/Riyadh');
beforeAll(async () => {
  co = await company();
});

describe('another organisation', () => {
  it('sees nothing of an invoice, its lines, VAT, payments or payment pages, and cannot touch them', async () => {
    const { id } = await invoice(co);
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today }));
    const stranger = await company();
    for (const table of [invoices, invoiceLines, invoiceTaxes, payments, paymentLinks, invoiceBalances]) {
      expect(await as(stranger, (tx) => tx.select().from(table))).toEqual([]);
    }
    await expectCode(
      as(stranger, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today })),
      DENIED
    );
    // Its own payment cannot point at the foreign invoice either.
    await expectCode(
      as(stranger, (tx) => tx.insert(payments).values({ orgId: stranger.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today })),
      'payment_invoice_invalid'
    );
    await expectCode(
      as(stranger, (tx) => draftCreditNote(tx, stranger.ctx, id)),
      'credit_invalid'
    );
  });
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
