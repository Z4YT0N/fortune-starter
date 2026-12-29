import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { taxRates } from '@/core/documents/schema';
import { moyasarPayments } from '@/core/integrations/payments/moyasar';
import { notifications } from '@/core/notifications/schema';
import { documentSettings } from '@/core/documents/settings';
import { organisations } from '@/core/organisations/schema';
import { writeSettings } from '@/core/settings/settings';
import { todayIn } from '@/lib/dates';
import { as, DENIED, expectCode, newOrg } from '@tests/integration/helpers';
import { products } from '../../catalog/schema';
import { closeStalePages, openPaymentPage, syncPaymentPage } from '../payments';
import { gatewayReceipts, invoiceBalances, invoiceLines, invoices, invoiceTaxes, paymentLinks, payments } from '../schema';
import { invoiceInput } from '../input';
import { draftCreditNote, invoiceById, issueInvoice, saveDraft } from '../service';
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
    for (const table of [invoices, invoiceLines, invoiceTaxes, payments, paymentLinks, gatewayReceipts, invoiceBalances]) {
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

describe('returning an invoice in parts', () => {
  /** Issues a credit note with the given content, or for everything that is left. */
  const credit = (
    shop: Company,
    originalId: string,
    line?: { quantity: string; unitPrice?: string },
    discount: { discountType?: 'percent' | 'amount'; discountValue?: string } = {}
  ) =>
    as(shop, async (tx) => {
      const id = await draftCreditNote(tx, shop.ctx, originalId);
      const reason = { creditReasonCode: 'returned', creditReason: 'إرجاع' } as const;
      if (line) {
        const original = (await invoiceById(tx, originalId))!;
        const [first] = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, originalId));
        const lines = [{ ...shop.document().lines[0], unitPrice: first.unitPrice, ...line }];
        const values = invoiceInput.parse({
          ...shop.document({ currency: original.currency, lines, ...discount }),
          exchangeRate: original.exchangeRate,
          ...reason
        });
        await saveDraft(tx, shop.ctx, values, { id });
      } else await tx.update(invoices).set(reason).where(eq(invoices.id, id));
      return issueInvoice(tx, shop.ctx, id);
    });
  const line = (quantity: string, unitPrice: string) => [{ ...co.document().lines[0], quantity, unitPrice }];

  it('ends at exactly zero, although every part was rounded', async () => {
    // Half of 0.08 is 0.04, plus 0.006 VAT, rounded to 0.01: twice that is a halala more than the invoice.
    const small = await invoice(co, { lines: line('2', '0.04') });
    expect(small.total).toBe(9);
    expect((await credit(co, small.id, { quantity: '1' })).total).toBe(4);
    expect((await credit(co, small.id)).total).toBe(5);
    expect(await balance(co, small.id)).toMatchObject({ balance: 0, paymentStatus: 'credited' });

    const thirds = await invoice(co, { lines: line('3', '33.33') });
    const notes = [await credit(co, thirds.id, { quantity: '1' }), await credit(co, thirds.id, { quantity: '1' }), await credit(co, thirds.id)];
    expect(notes.reduce((sum, note) => sum + note.taxTotal, 0)).toBe(thirds.taxTotal);
    expect(await balance(co, thirds.id)).toMatchObject({ balance: 0, paymentStatus: 'credited' });
    await expectCode(credit(co, thirds.id), 'credit_nothing_left');
  });

  it('ends at zero in the currency of the books as well', async () => {
    const dollars = await invoice(co, { currency: 'USD', exchangeRate: '3.7512', lines: line('3', '9.99') });
    const notes = [await credit(co, dollars.id, { quantity: '1' }), await credit(co, dollars.id, { quantity: '1' }), await credit(co, dollars.id)];
    for (const key of ['total', 'taxTotal', 'totalBase', 'taxTotalBase'] as const)
      expect([key, notes.reduce((sum, note) => sum + note[key], 0)]).toEqual([key, dollars[key]]);
  });

  it('ends at zero when the parts of a small price were rounded, and when only a discount is left', async () => {
    // 2 x 0.014 is 0.03, one of them is 0.01: what is left is 0.02, which is not the price of one.
    const tiny = await invoice(co, { lines: line('2', '0.014') });
    await credit(co, tiny.id, { quantity: '1' });
    const rest = await credit(co, tiny.id);
    expect(rest.subtotal).toBe(2);
    expect(await balance(co, tiny.id)).toMatchObject({ balance: 0 });

    // The whole line was returned with a discount of 10: 10 are left, and no line.
    const { id } = await invoice(co, { lines: line('1', '100') });
    await credit(co, id, { quantity: '1' }, { discountType: 'amount', discountValue: '10' });
    expect((await credit(co, id)).taxableTotal).toBe(1000);
    expect(await balance(co, id)).toMatchObject({ balance: 0 });

    // More of the discount is left than the line is worth.
    const reduced = await invoice(co, { lines: line('10', '1'), discountType: 'amount', discountValue: '5' });
    await credit(co, reduced.id, { quantity: '9', unitPrice: '0.10' });
    expect((await credit(co, reduced.id)).taxableTotal).toBe(410);
    expect(await balance(co, reduced.id)).toMatchObject({ balance: 0 });
  });

  it('ends at zero for any invoice and any parts', async () => {
    let seed = 7;
    const random = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
    for (let round = 0; round < 15; round++) {
      const lines = Array.from({ length: 1 + random(3) }, () => ({
        ...co.document().lines[0],
        quantity: `${1 + random(4)}.${random(100)}`,
        unitPrice: `${random(40)}.${1 + random(999)}`,
        discountPercent: `${random(3) * 7}.5`,
        taxRateId: random(3) === 0 ? co.zero : co.rate
      }));
      const foreign = random(2) === 0;
      const made = await invoice(co, {
        lines,
        discountValue: `${random(20)}.5`,
        ...(foreign ? { currency: 'USD', exchangeRate: '3.7513' } : {})
      });
      const notes = [];
      for (let part = 0; part < 2; part++) {
        // Changes the proposal for everything that is left into a part of it.
        notes.push(
          await as(co, async (tx) => {
            const id = await draftCreditNote(tx, co.ctx, made.id);
            const draft = (await invoiceById(tx, id))!;
            const rows = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id));
            const part = rows
              .slice(0, 1)
              .map((row) => ({ ...row, quantity: String(Math.ceil(Number(row.quantity) * 5000) / 10_000), unitPrice: row.unitPrice }));
            const reason = { creditReasonCode: 'returned', creditReason: 'إرجاع' } as const;
            await saveDraft(tx, co.ctx, invoiceInput.parse({ ...draft, ...reason, discountType: 'percent', discountValue: '10', lines: part }), { id });
            return issueInvoice(tx, co.ctx, id);
          }).catch((error) => {
            // Half of the smallest amount rounds up to all of it, or to more than is left of the group.
            expect(String(error.cause ?? error)).toMatch(/credit_exceeds_invoice|credit_nothing_left/);
            return null;
          })
        );
      }
      notes.push(await credit(co, made.id).catch(() => null));
      for (const key of ['total', 'taxTotal', 'totalBase', 'taxTotalBase'] as const)
        expect([round, key, notes.reduce((sum, note) => sum + (note?.[key] ?? 0), 0)]).toEqual([round, key, made[key]]);
    }
  });

  it('is not issued with an amount nobody has seen: another credit note came first, so it has to be saved again', async () => {
    const { id, total } = await invoice(co, { lines: line('2', '0.04') });
    const reason = { creditReasonCode: 'returned', creditReason: 'إرجاع' } as const;
    const values = invoiceInput.parse({ ...co.document({ lines: line('1', '0.04') }), exchangeRate: '1', ...reason });
    const early = await as(co, async (tx) => {
      const draft = await draftCreditNote(tx, co.ctx, id);
      await saveDraft(tx, co.ctx, values, { id: draft });
      return draft;
    });
    const first = await credit(co, id, { quantity: '1' });
    const again = () => as(co, (tx) => issueInvoice(tx, co.ctx, early));
    await expectCode(again(), 'credit_outdated');
    await as(co, (tx) => saveDraft(tx, co.ctx, values, { id: early }));
    const second = await again();
    expect(first.total + second.total).toBe(total);
    expect(await balance(co, id)).toMatchObject({ balance: 0 });
  });

  it('works when part of the price was returned instead of part of the quantity', async () => {
    const { id } = await invoice(co, { lines: line('2', '100'), discountValue: '10' });
    await credit(co, id, { quantity: '1', unitPrice: '17.77' });
    await credit(co, id);
    expect(await balance(co, id)).toMatchObject({ balance: 0, paymentStatus: 'credited' });
  });
});

describe('issuing', () => {
  it('refuses a draft that changed after the person looked at it', async () => {
    const issueAt = (id: string, version: string) => as(co, (tx) => issueInvoice(tx, co.ctx, id, version));
    const values = invoiceInput.parse({ exchangeRate: '1', ...co.document() });
    const id = await as(co, (tx) => saveDraft(tx, co.ctx, values));
    const seen = (await as(co, (tx) => invoiceById(tx, id)))!.updatedAt.toISOString();
    await as(co, (tx) => saveDraft(tx, co.ctx, { ...values, notes: 'سعر آخر' }, { id }));
    await expect(issueAt(id, seen)).rejects.toMatchObject({ code: 'changed_meanwhile' });
    const now = (await as(co, (tx) => invoiceById(tx, id)))!.updatedAt.toISOString();
    expect((await issueAt(id, now)).status).toBe('issued');
  });

  it('needs an exchange rate for another currency, and keeps the currency of the books from then on', async () => {
    await expect(invoice(co, { currency: 'USD' })).rejects.toMatchObject({ code: 'exchange_rate_missing' });
    await expectCode(
      as(co, (tx) => tx.update(organisations).set({ baseCurrency: 'USD' }).where(eq(organisations.id, co.orgId))),
      'base_currency_locked'
    );
  });

  it('keeps the bank account that was on the paper, when the settings change later', async () => {
    const shop = await company();
    const bank = { language: 'ar' as const, footer: '', bankName: 'مصرف أ', iban: 'SA0380000000608010167519', accountName: 'شركة الاختبار' };
    await as(shop, (tx) => writeSettings(tx, shop.orgId, documentSettings, bank));
    const { id } = await invoice(shop);
    await as(shop, (tx) => writeSettings(tx, shop.orgId, documentSettings, { ...bank, bankName: 'مصرف ب' }));
    expect((await as(shop, (tx) => invoiceById(tx, id)))!.bank).toMatchObject({ bankName: 'مصرف أ' });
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
  /** What happens in the office while the gateway makes a page. */
  let whileCreating = async () => {};
  beforeAll(async () => {
    server = createServer(async (request, response) => {
      let text = '';
      for await (const chunk of request) text += String(chunk);
      requests.push({ method: request.method, authorization: request.headers.authorization, body: text ? JSON.parse(text) : {} });
      if (request.method === 'POST') {
        const down = await whileCreating().then(
          () => false,
          () => true
        );
        if (down) {
          response.statusCode = 503;
          response.end('down');
          return;
        }
        const id = randomUUID();
        const { amount, currency } = JSON.parse(text);
        pages.set(id, { status: 'initiated', amount, currency, payments: [] });
        response.end(JSON.stringify({ id, status: 'initiated', url: `https://pay.example/${id}` }));
      } else if (request.method === 'PUT') {
        const id = request.url!.match(/invoices\/(.+)\/cancel$/)![1];
        const page = pages.get(id)!;
        if (page.status !== 'initiated') response.statusCode = 400;
        else page.status = 'canceled';
        response.end(JSON.stringify({ id, url: '', ...page }));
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
    await openPaymentPage(co.ctx, id);
    const [link] = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.invoiceId, id)));
    return { ...link, gatewayRef: link.gatewayRef! };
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
    expect(await openPaymentPage(co.ctx, id)).toBe(link.url);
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

  it('keeps money that does not fit the invoice any more until a person has dealt with it', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: total, currency: 'SAR', method: 'cash', paidOn: today }));
    pay(link.gatewayRef, total);
    await Promise.all([syncPaymentPage(co.orgId, link.id), syncPaymentPage(co.orgId, link.id)]);
    expect(await as(co, (tx) => tx.select().from(payments).where(eq(payments.invoiceId, id)))).toHaveLength(1);
    const waiting = await as(co, (tx) => tx.select().from(gatewayReceipts).where(eq(gatewayReceipts.invoiceId, id)));
    expect(waiting).toMatchObject([{ amount: total, currency: 'SAR', paymentId: null, handledAt: null }]);
    // Nobody can make it look smaller, or make it disappear.
    await expectCode(
      as(co, (tx) => tx.update(gatewayReceipts).set({ amount: 1 })),
      DENIED
    );
    await expectCode(
      as(co, (tx) => tx.delete(gatewayReceipts)),
      DENIED
    );
    const told = await as(co, (tx) => tx.select().from(notifications).where(eq(notifications.type, 'payment_unmatched')));
    expect(told).toHaveLength(1);
    expect(told[0].href).toBe(`/invoices/${id}`);
  });

  it('gives two people who ask at the same moment one page', async () => {
    const { id } = await invoice(co);
    const before = pages.size;
    const answers = await Promise.allSettled([1, 2, 3].map(() => openPaymentPage(co.ctx, id)));
    expect(pages.size).toBe(before + 1);
    const urls = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
    expect(new Set(urls).size).toBe(1);
    for (const answer of answers) if (answer.status === 'rejected') expect(answer.reason).toMatchObject({ code: 'payment_page_busy' });
    expect(await openPaymentPage(co.ctx, id)).toBe(urls[0]);
  });

  it('does not hand out a page when the amount due changed while it was made', async () => {
    const { id, total } = await invoice(co);
    whileCreating = async () => {
      await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 4000, currency: 'SAR', method: 'cash', paidOn: today }));
      await closeStalePages(co.orgId, id);
    };
    await expect(openPaymentPage(co.ctx, id)).rejects.toMatchObject({ code: 'changed_meanwhile' });
    whileCreating = async () => {};
    await openPaymentPage(co.ctx, id);
    const links = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.invoiceId, id)));
    expect(new Map(links.map((row) => [row.amount, row.status]))).toEqual(
      new Map([
        [total, 'closed'],
        [total - 4000, 'open']
      ])
    );
  });

  it('can be tried again after the gateway failed', async () => {
    const { id } = await invoice(co);
    whileCreating = async () => {
      throw new Error('down');
    };
    await expect(openPaymentPage(co.ctx, id)).rejects.toThrow('Moyasar answered 503');
    whileCreating = async () => {};
    expect(await openPaymentPage(co.ctx, id)).toMatch(/^https:\/\/pay\.example/);
  });

  it('closes a page that asks for more than what is due now', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    const transfer = { orgId: co.orgId, invoiceId: id, amount: 5000, currency: 'SAR', method: 'bank_transfer', paidOn: today } as const;
    await as(co, (tx) => tx.insert(payments).values(transfer));
    await closeStalePages(co.orgId, id);
    expect(pages.get(link.gatewayRef)!.status).toBe('canceled');
    await openPaymentPage(co.ctx, id);
    const links = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.invoiceId, id)));
    expect(links.map((row) => [row.amount, row.status]).toSorted()).toEqual(
      [
        [total - 5000, 'open'],
        [total, 'closed']
      ].toSorted()
    );
  });

  it('records a page that was paid before it could be closed', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    pay(link.gatewayRef, total);
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today }));
    await closeStalePages(co.orgId, id);
    expect(await as(co, (tx) => tx.select().from(gatewayReceipts).where(eq(gatewayReceipts.invoiceId, id)))).toHaveLength(1);
    const [after] = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.id, link.id)));
    expect(after.status).toBe('paid');
  });

  it('keeps money from a customer who had already started when the page was closed', async () => {
    const { id, total } = await invoice(co);
    const link = await open(id);
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today }));
    await closeStalePages(co.orgId, id);
    pay(link.gatewayRef, total);
    await Promise.all([syncPaymentPage(co.orgId, link.id), syncPaymentPage(co.orgId, link.id)]);
    expect(await as(co, (tx) => tx.select().from(gatewayReceipts).where(eq(gatewayReceipts.invoiceId, id)))).toMatchObject([
      { amount: total, paymentId: null }
    ]);
  });

  it('makes a new page also when the gateway refuses to close the old one', async () => {
    const { id, total } = await invoice(co);
    const old = await open(id);
    pages.get(old.gatewayRef)!.status = 'failed';
    await as(co, (tx) => tx.insert(payments).values({ orgId: co.orgId, invoiceId: id, amount: 100, currency: 'SAR', method: 'cash', paidOn: today }));
    const url = await openPaymentPage(co.ctx, id);
    const [fresh] = await as(co, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.url, url)));
    expect(fresh).toMatchObject({ amount: total - 100, status: 'open' });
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
