import 'server-only';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { documentInput } from '@/core/documents/input';
import type { Tx } from '@/core/db/client';
import { currencyExponent, minorToDecimal, parseDecimal, percentOf, toMinor, toSafeNumber, multiply, type DocumentTotals } from '@/lib/money';
import { invoiceLines, invoices, invoiceTaxes } from './schema';
import type { Invoice } from './service';

/**
 * What is left of an invoice after its credit notes: the content of the credit note that closes it.
 *
 * Its amounts are subtracted, not calculated. Several credit notes that are each rounded correctly can differ from
 * the invoice by a halala: half of 0.08 plus 15% VAT, twice, is 0.10 and not 0.09. The last one takes exactly what
 * is left, so returning everything always ends at zero. The database knows the same rule: see `closes_invoice` in
 * guards.sql.
 */
type Content = z.output<typeof documentInput>;
export type Remainder = {
  values: Pick<Content, 'discountType' | 'discountValue' | 'lines'>;
  lineIds: string[];
  amounts: DocumentTotals;
};

export async function remainderOf(tx: Tx, original: Invoice): Promise<Remainder | null> {
  const notes = and(eq(invoices.originalInvoiceId, original.id), eq(invoices.status, 'issued'));
  const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, original.id)).orderBy(invoiceLines.position);
  const taxes = await tx.select().from(invoiceTaxes).where(eq(invoiceTaxes.invoiceId, original.id));
  const doneLines = await tx.select({ line: invoiceLines }).from(invoiceLines).innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId)).where(notes);
  const doneTaxes = await tx.select({ tax: invoiceTaxes }).from(invoiceTaxes).innerJoin(invoices, eq(invoices.id, invoiceTaxes.invoiceId)).where(notes);

  const exponent = currencyExponent(original.currency);
  const open: { id: string; values: Content['lines'][number]; net: number; discountAmount: number; taxAmount: number }[] = [];
  for (const line of lines) {
    const credited = doneLines.map((row) => row.line).filter((row) => row.originalLineId === line.id);
    const net = line.net - credited.reduce((sum, row) => sum + row.net, 0);
    if (net <= 0) continue;
    const samePrice = credited.every((row) => row.unitPrice === line.unitPrice && row.discountPercent === line.discountPercent);
    const quantity = credited.reduce((left, row) => left - toUnits(row.quantity), toUnits(line.quantity));
    const common = {
      productId: line.productId,
      name: line.name,
      nameEn: line.nameEn,
      description: line.description,
      unit: line.unit,
      taxRateId: line.taxRateId
    };
    const taxAmount = toSafeNumber(percentOf(BigInt(net), parseDecimal(line.taxRate)));
    if (samePrice && quantity > 0n) {
      const values = { ...common, quantity: minorToDecimal(quantity, 4), unitPrice: line.unitPrice, discountPercent: line.discountPercent };
      const gross = toSafeNumber(toMinor(multiply(parseDecimal(values.quantity), parseDecimal(values.unitPrice)), exponent));
      open.push({ id: line.id, values, net, discountAmount: gross - net, taxAmount });
    } else {
      // Part of the price was credited, not part of the quantity: what is left is an amount.
      open.push({
        id: line.id,
        values: { ...common, quantity: '1', unitPrice: minorToDecimal(net, exponent), discountPercent: '0' },
        net,
        discountAmount: 0,
        taxAmount
      });
    }
  }

  const left = taxes
    .map((tax) => {
      const credited = doneTaxes
        .map((row) => row.tax)
        .filter((row) => row.category === tax.category && row.rate === tax.rate && row.reasonCode === tax.reasonCode);
      const rest = (key: 'taxable' | 'tax' | 'taxableBase' | 'taxBase') => tax[key] - credited.reduce((sum, row) => sum + row[key], 0);
      return {
        category: tax.category,
        rate: tax.rate,
        reasonCode: tax.reasonCode,
        reason: tax.reason,
        taxable: rest('taxable'),
        tax: rest('tax'),
        taxableBase: rest('taxableBase'),
        taxBase: rest('taxBase')
      };
    })
    .filter((tax) => tax.taxable !== 0 || tax.tax !== 0 || tax.taxableBase !== 0 || tax.taxBase !== 0);
  const total = (key: 'taxable' | 'tax' | 'taxableBase' | 'taxBase') => left.reduce((sum, tax) => sum + tax[key], 0);

  const subtotal = open.reduce((sum, line) => sum + line.net, 0);
  const discountTotal = subtotal - total('taxable');
  // Nothing left, or credit notes with lines of their own that leave no sensible remainder.
  if (!open.length || !left.length || discountTotal < 0) return null;
  return {
    values: {
      discountType: original.discountType,
      discountValue: original.discountType === 'percent' ? original.discountValue : minorToDecimal(discountTotal, exponent),
      lines: open.map((line) => line.values)
    },
    lineIds: open.map((line) => line.id),
    amounts: {
      lines: open.map(({ net, discountAmount, taxAmount }) => ({ net, discountAmount, taxAmount })),
      taxes: left,
      subtotal,
      discountTotal,
      taxableTotal: total('taxable'),
      taxTotal: total('tax'),
      total: total('taxable') + total('tax'),
      taxTotalBase: total('taxBase'),
      totalBase: total('taxableBase') + total('taxBase')
    }
  };
}

/** Quantities have at most four decimals. */
const toUnits = (quantity: string) => toMinor(parseDecimal(quantity), 4);
const same = (a: string, b: string) => toMinor(parseDecimal(a), 8) === toMinor(parseDecimal(b), 8);

/** Does the draft credit exactly what is left? */
export const isRemainder = (values: Remainder['values'], rest: Remainder['values']) =>
  values.discountType === rest.discountType &&
  same(values.discountValue, rest.discountValue) &&
  values.lines.length === rest.lines.length &&
  values.lines.every((line, index) => {
    const other = rest.lines[index];
    return (
      line.name === other.name &&
      line.taxRateId === other.taxRateId &&
      same(line.quantity, other.quantity) &&
      same(line.unitPrice, other.unitPrice) &&
      same(line.discountPercent, other.discountPercent)
    );
  });
