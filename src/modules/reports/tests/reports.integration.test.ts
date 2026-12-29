import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { todayIn } from '@/lib/dates';
import { as } from '@tests/integration/helpers';
import { invoices, invoiceTaxes } from '../../invoicing/schema';
import { draftCreditNote, issueInvoice } from '../../invoicing/service';
import { company, invoice, type Company } from '../../invoicing/tests/company';
import { reports } from '../reports';

const today = todayIn('Asia/Riyadh');
const report = (co: Company, key: string, from: string, to: string) =>
  as(co, (tx) => reports.find((item) => item.key === key)!.load(tx, { from, to, ctx: { ...co.ctx, locale: 'ar' }, limit: 100 }));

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
