import 'server-only';
import { asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Context } from '@/core/context/context';
import type { Tx } from '@/core/db/client';
import { priceDocument } from '@/core/documents/pricing';
import { AppError } from '@/core/errors';
import { customerById, partyOf } from '../customers/queries';
import { invoiceInput } from '../invoicing/input';
import { saveDraft } from '../invoicing/service';
import type { quotationInput } from './input';
import { quotationLines, quotations } from './schema';

export type Quotation = typeof quotations.$inferSelect;
type Who = Pick<Context, 'org' | 'user'>;

export async function quotationById(tx: Tx, id: string): Promise<Quotation | null> {
  const [row] = await tx.select().from(quotations).where(eq(quotations.id, id));
  return row ?? null;
}

export const quotationLinesOf = (tx: Tx, id: string) =>
  tx.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.position));

export async function saveQuotation(tx: Tx, ctx: Who, values: z.output<typeof quotationInput>, options: { id?: string; version?: string } = {}) {
  const customer = await customerById(tx, values.customerId);
  if (!customer) throw new AppError('customer_missing', {}, { customerId: 'required' });
  const { lines, totals } = await priceDocument(tx, values, { currency: values.currency, exchangeRate: '1' });
  const { taxTotalBase: _, totalBase: __, ...amounts } = totals;
  const { lines: ___, ...fields } = values;
  const content = { ...fields, ...amounts, buyer: partyOf(customer) };

  let id = options.id;
  if (id) {
    const [current] = await tx.select().from(quotations).where(eq(quotations.id, id)).for('no key update');
    if (!current) throw new AppError('not_found');
    if (current.convertedInvoiceId || current.status === 'accepted' || current.status === 'rejected') throw new AppError('quotation_locked');
    if (options.version && current.updatedAt.toISOString() !== options.version) throw new AppError('changed_meanwhile');
    // What the customer's link shows is what was sent. A change makes it a draft until it is sent again.
    await tx
      .update(quotations)
      .set({ ...content, status: 'draft' })
      .where(eq(quotations.id, id));
    await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
  } else {
    [{ id }] = await tx
      .insert(quotations)
      .values({ ...content, orgId: ctx.org.id, createdBy: ctx.user.id })
      .returning({ id: quotations.id });
  }
  await tx.insert(quotationLines).values(lines.map((line) => ({ ...line, orgId: ctx.org.id, quotationId: id! })));
  return id!;
}

/**
 * Makes a draft invoice with the same content. The quotation is locked while the invoice exists. A quotation in
 * another currency needs the rate of the day: VAT is owed in the currency of the books.
 */
export async function convertQuotation(tx: Tx, ctx: Who, id: string, exchangeRate = '1'): Promise<string> {
  const [quotation] = await tx.select().from(quotations).where(eq(quotations.id, id)).for('no key update');
  if (!quotation) throw new AppError('not_found');
  if (quotation.convertedInvoiceId) throw new AppError('quotation_locked');
  if (quotation.status !== 'accepted') throw new AppError('quotation_not_accepted');
  const invoiceId = await saveDraft(
    tx,
    ctx,
    invoiceInput.parse({ ...quotation, reference: quotation.reference || quotation.number, exchangeRate, lines: await quotationLinesOf(tx, id) })
  );
  await tx.update(quotations).set({ convertedInvoiceId: invoiceId }).where(eq(quotations.id, id));
  return invoiceId;
}
