import { eq, inArray } from 'drizzle-orm';
import { withContext } from '@/core/db/client';
import type { DocumentInputValues } from '@/core/documents/input';
import { zatcaQr } from '@/core/documents/zatca-qr';
import { addDays } from '@/lib/dates';
import { minorToDecimal } from '@/lib/money';
import { products } from '../catalog/schema';
import { customers } from '../customers/schema';
import type { Demo } from '../types';
import { invoiceInput } from './input';
import { invoiceBalances, invoices, payments } from './schema';
import { draftCreditNote, issueInvoice, saveDraft, sellerOf } from './service';

/** Makes believable documents from the demo customers and products. Quotations use it too. */
export async function demoDocuments({ me, random, pick, between }: Demo) {
  const { people, items } = await withContext(me, async (tx) => ({
    people: await tx.select({ id: customers.id }).from(customers).orderBy(customers.phone),
    items: await tx.select().from(products).orderBy(products.name)
  }));
  return (): DocumentInputValues => ({
    customerId: pick(people).id,
    currency: 'SAR',
    discountType: 'percent',
    discountValue: random() < 0.2 ? '3' : '0',
    reference: random() < 0.4 ? `PO-${between(1000, 9999)}` : null,
    notes: null,
    terms: null,
    lines: Array.from({ length: between(1, 5) }, () => {
      const item = pick(items);
      return {
        productId: item.id,
        name: item.name,
        nameEn: item.nameEn,
        description: item.description,
        unit: item.unit,
        unitPrice: item.unitPrice,
        quantity: String(item.kind === 'service' ? between(1, 12) : between(1, 40)),
        discountPercent: random() < 0.15 ? '5' : '0',
        taxRateId: item.taxRateId!
      };
    })
  });
}

const INVOICES = 74;

export async function seed(demo: Demo) {
  const { me, ctx, today, random, pick, between, asOwner } = demo;
  const document = await demoDocuments(demo);

  // Drafts through the real code, spread over a year and denser towards today.
  const drafts: { id: string; day: string }[] = [];
  for (let index = 0; index < INVOICES; index++) {
    const day = addDays(today, -Math.round(360 * (1 - index / INVOICES) ** 1.15) - 1);
    const values = invoiceInput.parse({ ...document(), supplyDate: day, dueDate: addDays(day, pick([15, 30, 30, 45])), exchangeRate: '1' });
    drafts.push({ id: await withContext(me, (tx) => saveDraft(tx, ctx, values)), day });
  }

  // Issuing uses the clock, and the database accepts no other time. Only its owner can give demo invoices
  // a past date, by switching the guard off for one transaction.
  const seller = sellerOf(ctx.org);
  await asOwner('begin');
  await asOwner('alter table invoices disable trigger invoices_guard');
  for (const [index, { id, day }] of drafts.entries()) {
    const seq = index + 1;
    const issuedAt = new Date(`${day}T${String(between(8, 16)).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}:00+03:00`);
    const [{ total, tax }] = await asOwner<{ total: string; tax: string }>('select total, tax_total as tax from invoices where id = $1', [id]);
    const qr = zatcaQr({
      sellerName: seller.name,
      vatNumber: seller.vatNumber!,
      issuedAt,
      total: minorToDecimal(BigInt(total), 2),
      vatTotal: minorToDecimal(BigInt(tax), 2)
    });
    await asOwner(
      `update invoices set status = 'issued', seq = $2, issue_seq = $2, number = $3, issued_at = $4, issue_date = $5, issued_by = $6,
         seller = $7, qr = $8, created_at = $4, updated_at = $4 where id = $1`,
      [id, seq, `INV-${day.slice(0, 4)}-${String(seq).padStart(5, '0')}`, issuedAt, day, me.userId, seller, qr]
    );
  }
  await asOwner('alter table invoices enable trigger invoices_guard');
  await asOwner(`insert into document_counters (org_id, kind, prefix, last_number) values ($1, 'invoice', 'INV-', $2), ($1, 'tax_document', '', $2)`, [
    me.orgId,
    INVOICES
  ]);
  await asOwner('commit');

  // Older invoices are mostly paid, newer ones mostly not.
  await withContext(me, async (tx) => {
    const ids = drafts.map((draft) => draft.id);
    const issued = await tx
      .select({ id: invoices.id, total: invoices.total, day: invoices.issueDate })
      .from(invoices)
      .where(inArray(invoices.id, ids))
      .orderBy(invoices.issueSeq);
    for (const invoice of issued) {
      const age = (Date.parse(today) - Date.parse(invoice.day!)) / 86_400_000;
      const chance = random();
      if (chance > (age > 90 ? 0.94 : age > 40 ? 0.72 : 0.3)) continue;
      const partial = chance > (age > 90 ? 0.9 : 0.2);
      await tx.insert(payments).values({
        orgId: me.orgId,
        invoiceId: invoice.id,
        amount: partial ? Math.round(invoice.total * 0.4) : invoice.total,
        currency: 'SAR',
        method: pick(['bank_transfer', 'bank_transfer', 'card', 'cash'] as const),
        paidOn: addDays(invoice.day!, Math.min(between(3, 38), Math.floor(age))),
        reference: `TRX${between(100000, 999999)}`
      });
    }
  });

  // One credit note and two drafts, through the real code.
  await withContext(me, async (tx) => {
    const [unpaid] = await tx.select({ id: invoiceBalances.invoiceId }).from(invoiceBalances).where(eq(invoiceBalances.paymentStatus, 'unpaid')).limit(1);
    const note = await draftCreditNote(tx, ctx, unpaid.id);
    await tx.update(invoices).set({ creditReasonCode: 'returned', creditReason: 'إرجاع سلع أو خدمات' }).where(eq(invoices.id, note));
    await issueInvoice(tx, ctx, note);
    for (let index = 0; index < 2; index++) await saveDraft(tx, ctx, invoiceInput.parse({ ...document(), exchangeRate: '1' }));
  });
}
