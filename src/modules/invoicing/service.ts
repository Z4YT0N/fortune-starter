import 'server-only';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Context, Organisation } from '@/core/context/context';
import type { Tx } from '@/core/db/client';
import type { Party } from '@/core/documents/columns';
import { priceDocument, ratesUsedBy } from '@/core/documents/pricing';
import { isSaudiVatNumber, zatcaQr } from '@/core/documents/zatca-qr';
import { AppError } from '@/core/errors';
import { readSettings } from '@/core/settings/settings';
import { addDays, todayIn } from '@/lib/dates';
import { currencyExponent, minorToDecimal } from '@/lib/money';
import { customerById, partyOf, type Customer } from '../customers/queries';
import { einvoicing } from './einvoicing';
import type { invoiceInput } from './input';
import { invoiceLines, invoices, invoiceTaxes } from './schema';
import { invoicingSettings } from './settings';

export type Invoice = typeof invoices.$inferSelect;
type Values = z.output<typeof invoiceInput>;

const taxTypeOf = (customer: Customer) => (customer.type === 'business' ? 'standard' : 'simplified') as Invoice['taxType'];

export const sellerOf = (org: Organisation): Party => ({
  name: org.name,
  nameEn: org.nameEn,
  vatNumber: org.vatNumber,
  idScheme: org.crNumber ? 'CRN' : null,
  idNumber: org.crNumber,
  buildingNo: org.buildingNo,
  street: org.street,
  district: org.district,
  city: org.city,
  postalCode: org.postalCode,
  country: org.country,
  phone: org.phone,
  email: org.email
});

/** Creates a draft, or replaces the content of one. Returns its id. */
export async function saveDraft(
  tx: Tx,
  ctx: Pick<Context, 'org' | 'user'>,
  values: Values,
  options: { id?: string; /** `updatedAt` the editor started from. */ version?: string; credit?: { original: Invoice; lineIds: (string | null)[] } } = {}
): Promise<string> {
  const current = options.id ? await lockInvoice(tx, options.id) : null;
  if (current && current.status !== 'draft') throw new AppError('invoice_issued');
  if (current && options.version && current.updatedAt.toISOString() !== options.version) throw new AppError('changed_meanwhile');

  // A credit note keeps the customer, currency and rate of the invoice it corrects.
  const original = options.credit?.original ?? (current?.originalInvoiceId ? await invoiceById(tx, current.originalInvoiceId) : null);
  const fixed = original
    ? { customerId: original.customerId, currency: original.currency, exchangeRate: original.exchangeRate }
    : { customerId: values.customerId, currency: values.currency, exchangeRate: values.currency === ctx.org.baseCurrency ? '1' : values.exchangeRate };

  const customer = await customerById(tx, fixed.customerId);
  if (!customer) throw new AppError('customer_missing', {}, { customerId: 'required' });
  const priced = await priceDocument(
    tx,
    { ...values, ...fixed },
    { currency: ctx.org.baseCurrency, exchangeRate: fixed.exchangeRate },
    original ? ratesUsedBy(await linesOf(tx, original.id)) : undefined
  );
  const content = {
    ...fixed,
    ...priced.totals,
    taxType: original?.taxType ?? taxTypeOf(customer),
    buyer: original?.buyer ?? partyOf(customer),
    baseCurrency: ctx.org.baseCurrency,
    discountType: values.discountType,
    discountValue: values.discountValue,
    supplyDate: values.supplyDate,
    dueDate: original ? null : values.dueDate,
    reference: values.reference,
    notes: values.notes,
    terms: values.terms,
    creditReasonCode: original ? values.creditReasonCode : null,
    creditReason: original ? values.creditReason : null
  };

  let id = options.id;
  let lineIds = options.credit?.lineIds;
  if (id) {
    // Which invoice line each position credits survives an edit as long as the product line does.
    if (original) lineIds = await originalLineIds(tx, id, values);
    await tx.update(invoices).set(content).where(eq(invoices.id, id));
    await tx.delete(invoiceLines).where(eq(invoiceLines.invoiceId, id));
    await tx.delete(invoiceTaxes).where(eq(invoiceTaxes.invoiceId, id));
  } else {
    [{ id }] = await tx
      .insert(invoices)
      .values({ ...content, orgId: ctx.org.id, createdBy: ctx.user.id, kind: original ? 'credit_note' : 'invoice', originalInvoiceId: original?.id })
      .returning({ id: invoices.id });
  }
  const parent = { orgId: ctx.org.id, invoiceId: id! };
  await tx.insert(invoiceLines).values(priced.lines.map((line, index) => ({ ...line, ...parent, originalLineId: lineIds?.[index] })));
  await tx.insert(invoiceTaxes).values(priced.taxes.map((tax) => ({ ...tax, ...parent })));
  return id!;
}

async function originalLineIds(tx: Tx, id: string, values: Values) {
  const previous = await linesOf(tx, id);
  return values.lines.map((line) => {
    const index = previous.findIndex((row) => row.name === line.name && row.productId === line.productId);
    return index < 0 ? null : previous.splice(index, 1)[0].originalLineId;
  });
}

/**
 * Issues a draft: gives it a number, a time and a QR code, and freezes it. All of it in the caller's
 * transaction, so a failure leaves the draft as it was and the number unused.
 */
export async function issueInvoice(tx: Tx, ctx: Pick<Context, 'org' | 'user'>, id: string): Promise<Invoice> {
  const draft = await lockInvoice(tx, id);
  if (draft.status !== 'draft') throw new AppError('invoice_issued');

  // The customer's details as they are today: somebody may have completed them since the draft was saved.
  const customer = draft.kind === 'invoice' ? await customerById(tx, draft.customerId) : null;
  const buyer = customer ? partyOf(customer) : draft.buyer;
  const taxType = customer ? taxTypeOf(customer) : draft.taxType;
  const seller = sellerOf(ctx.org);
  assertComplete(seller, buyer, taxType, draft);

  // The transaction's own clock, in whole seconds. The database accepts no other issue time.
  const { rows } = await tx.execute<{ seconds: string }>(sql`select extract(epoch from date_trunc('second', now()))::bigint as seconds`);
  const issuedAt = new Date(Number(rows[0].seconds) * 1000);
  const issueDate = todayIn(ctx.org.timezone, issuedAt);
  const settings = await readSettings(tx, ctx.org.id, invoicingSettings);
  const amount = (value: number) => minorToDecimal(value, currencyExponent(draft.currency));

  let qr: string | null = null;
  if (seller.vatNumber) {
    try {
      qr = zatcaQr({ sellerName: seller.name, vatNumber: seller.vatNumber, issuedAt, total: amount(draft.total), vatTotal: amount(draft.taxTotal) });
    } catch {
      throw new AppError('seller_name_too_long');
    }
  }

  const [issued] = await tx
    .update(invoices)
    .set({
      status: 'issued',
      issuedAt,
      seller,
      buyer,
      taxType,
      qr,
      supplyDate: draft.supplyDate ?? issueDate,
      dueDate: draft.kind === 'invoice' ? (draft.dueDate ?? addDays(issueDate, settings.paymentTermDays)) : null
    })
    .where(eq(invoices.id, id))
    .returning();
  await einvoicing.afterIssue(tx, issued);
  return issued;
}

/** The content ZATCA requires, checked with a message that says exactly what is missing. */
function assertComplete(seller: Party, buyer: Party, taxType: Invoice['taxType'], draft: Invoice) {
  const missing = (party: Party, keys: (keyof Party)[]) => keys.filter((key) => !party[key]);
  const address: (keyof Party)[] = ['street', 'city'];
  const saudiAddress: (keyof Party)[] = ['buildingNo', 'street', 'district', 'city', 'postalCode'];

  const sellerGaps = missing(seller, seller.country === 'SA' ? saudiAddress : address);
  if (!seller.vatNumber && draft.taxTotal > 0) sellerGaps.unshift('vatNumber');
  if (seller.vatNumber && seller.country === 'SA' && !isSaudiVatNumber(seller.vatNumber)) sellerGaps.unshift('vatNumber');
  if (sellerGaps.length) throw new AppError('seller_incomplete', { fields: sellerGaps.join(',') });

  if (taxType === 'standard') {
    const buyerGaps = missing(buyer, buyer.country === 'SA' ? saudiAddress : address);
    if (buyer.country === 'SA' && !buyer.vatNumber && !buyer.idNumber) buyerGaps.unshift('vatNumber');
    if (buyerGaps.length) throw new AppError('buyer_incomplete', { fields: buyerGaps.join(',') });
  }
  if (draft.kind === 'credit_note' && !draft.creditReason) throw new AppError('credit_reason_missing', {}, { creditReason: 'required' });
}

/** Reads an invoice and keeps others from changing it until the transaction ends. */
export async function lockInvoice(tx: Tx, id: string): Promise<Invoice> {
  const [row] = await tx.select().from(invoices).where(eq(invoices.id, id)).for('no key update');
  if (!row) throw new AppError('not_found');
  return row;
}

export async function invoiceById(tx: Tx, id: string): Promise<Invoice | null> {
  const [row] = await tx.select().from(invoices).where(eq(invoices.id, id));
  return row ?? null;
}

export const linesOf = (tx: Tx, invoiceId: string) =>
  tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, invoiceId)).orderBy(asc(invoiceLines.position));

/** A draft credit note with everything of the invoice that has not been credited yet. */
export async function draftCreditNote(tx: Tx, ctx: Pick<Context, 'org' | 'user'>, invoiceId: string): Promise<string> {
  const original = await invoiceById(tx, invoiceId);
  if (!original || original.kind !== 'invoice' || original.status !== 'issued') throw new AppError('credit_invalid');
  const credited = await tx
    .select({ lineId: invoiceLines.originalLineId, quantity: sql<string>`sum(${invoiceLines.quantity})` })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    .where(and(eq(invoices.originalInvoiceId, original.id), eq(invoices.status, 'issued'), isNotNull(invoiceLines.originalLineId)))
    .groupBy(invoiceLines.originalLineId);
  const done = new Map(credited.map((row) => [row.lineId, row.quantity]));

  const open = (await linesOf(tx, original.id))
    .map((line) => ({ ...line, quantity: subtract(line.quantity, done.get(line.id) ?? '0') }))
    .filter((line) => Number(line.quantity) > 0);
  if (!open.length) throw new AppError('credit_nothing_left');

  return saveDraft(
    tx,
    ctx,
    {
      ...original,
      // A fixed discount cannot be split over several credit notes by itself; the first one carries it.
      discountValue: original.discountType === 'percent' || !done.size ? original.discountValue : '0',
      supplyDate: null,
      dueDate: null,
      reference: original.number,
      notes: null,
      terms: null,
      creditReasonCode: null,
      creditReason: null,
      // Only what a line says: its id and its amounts belong to the original.
      lines: open.map(({ productId, name, nameEn, description, quantity, unit, unitPrice, discountPercent, taxRateId }) => ({
        productId,
        name,
        nameEn,
        description,
        quantity,
        unit,
        unitPrice,
        discountPercent,
        taxRateId
      }))
    },
    { credit: { original, lineIds: open.map((line) => line.id) } }
  );
}

/** Quantities have at most four decimals. */
const subtract = (a: string, b: string) => {
  const units = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(4, '0').slice(0, 4));
  };
  return minorToDecimal(units(a) - units(b), 4);
};
