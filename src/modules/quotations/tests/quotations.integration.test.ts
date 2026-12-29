import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { listNumbering, saveNumberFormat } from '@/core/documents/numbering';
import { documentCounters } from '@/core/settings/schema';
import { todayIn } from '@/lib/dates';
import { as, DENIED, expectCode } from '@tests/integration/helpers';
import { invoices } from '../../invoicing/schema';
import { company, type Company } from '../../invoicing/tests/company';
import { quotationInput } from '../input';
import { quotations } from '../schema';
import { convertQuotation, quotationById, saveQuotation } from '../service';

let co: Company;
const today = todayIn('Asia/Riyadh');
beforeAll(async () => {
  co = await company();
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

  it('in another currency needs the rate of the day when it becomes an invoice', async () => {
    const id = await quote({ currency: 'USD' });
    await as(co, (tx) => tx.update(quotations).set({ status: 'accepted' }).where(eq(quotations.id, id)));
    const convert = (rate?: string) => as(co, (tx) => convertQuotation(tx, co.ctx, id, rate));
    await expect(convert()).rejects.toMatchObject({ code: 'exchange_rate_missing' });
    const invoiceId = await convert('3.75');
    const [made] = await as(co, (tx) => tx.select().from(invoices).where(eq(invoices.id, invoiceId)));
    expect(made).toMatchObject({ currency: 'USD', total: 23000, totalBase: 86250 });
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
