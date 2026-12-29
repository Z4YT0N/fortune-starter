import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { documentInput } from '@/core/documents/input';
import type { Tx } from '@/core/db/client';
import { allocate, calculateDocument, currencyExponent, minorToDecimal, parseDecimal, toMinor, type TaxCategory, type TaxLeft } from '@/lib/money';
import { invoiceLines, invoices } from './schema';
import type { Invoice } from './service';

/** What earlier credit notes left of an invoice, for each VAT group. The database's own answer: see guards.sql. */
export async function leftToCredit(tx: Tx, invoiceId: string): Promise<TaxLeft[]> {
  const { rows } = await tx.execute<Record<keyof TaxLeft, string>>(sql`
    select category, rate, reason_code as "reasonCode", taxable, tax, taxable_base as "taxableBase", tax_base as "taxBase"
    from app.left_to_credit(${invoiceId})`);
  return rows.map((row) => ({
    category: row.category as TaxCategory,
    rate: row.rate,
    reasonCode: row.reasonCode,
    taxable: Number(row.taxable),
    tax: Number(row.tax),
    taxableBase: Number(row.taxableBase),
    taxBase: Number(row.taxBase)
  }));
}

type Content = Pick<z.output<typeof documentInput>, 'discountType' | 'discountValue' | 'lines'>;
type Line = typeof invoiceLines.$inferSelect;

/** The content of a credit note that returns everything that is left. Null when nothing is. */
export async function restOf(tx: Tx, original: Invoice): Promise<(Content & { lineIds: string[] }) | null> {
  const left = (await leftToCredit(tx, original.id)).filter((group) => group.taxable > 0);
  if (!left.length) return null;
  const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, original.id)).orderBy(invoiceLines.position);
  const credited = await tx
    .select({ lineId: invoiceLines.originalLineId, net: invoiceLines.net, quantity: invoiceLines.quantity })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    .where(and(eq(invoices.originalInvoiceId, original.id), eq(invoices.status, 'issued')));

  const exponent = currencyExponent(original.currency);
  const units = (quantity: string) => toMinor(parseDecimal(quantity), QUANTITY_SCALE);
  const open = lines
    .map((line) => {
      const notes = credited.filter((row) => row.lineId === line.id);
      return {
        line,
        net: notes.reduce((net, row) => net - row.net, line.net),
        quantity: notes.reduce((quantity, row) => quantity - units(row.quantity), units(line.quantity))
      };
    })
    .filter(({ net }) => net > 0);

  // First choice: the quantities that are left, with the price and the discounts of the invoice.
  const discountTotal = open.reduce((sum, { net }) => sum + net, 0) - left.reduce((sum, group) => sum + group.taxable, 0);
  const asInvoiced = {
    discountType: original.discountType,
    discountValue: original.discountType === 'percent' ? original.discountValue : minorToDecimal(discountTotal, exponent),
    lines: open.map(({ line, quantity }) => ({
      ...contentOf(line),
      quantity: minorToDecimal(quantity, QUANTITY_SCALE),
      unitPrice: line.unitPrice,
      discountPercent: line.discountPercent
    }))
  };
  if (open.every(({ quantity }) => quantity > 0n) && gives(left, { currency: original.currency, ...asInvoiced }, open))
    return { ...asInvoiced, lineIds: open.map(({ line }) => line.id) };

  // Part of a price was returned, or the parts were rounded: what is left is an amount and not a quantity.
  const amounts = left
    .flatMap((group) => {
      const inGroup = <T extends { line: Line }>(rows: T[]) => rows.filter(({ line }) => sameGroup(groupOf(line), group));
      const members = inGroup(open).length ? inGroup(open) : inGroup(lines.map((line) => ({ line, net: line.net })));
      const parts = allocate(
        BigInt(group.taxable),
        members.map(({ net }) => BigInt(net))
      );
      return members.map(({ line }, index) => ({ line, amount: parts[index] }));
    })
    .filter(({ amount }) => amount > 0n)
    .toSorted((a, b) => a.line.position - b.line.position);
  return {
    discountType: 'percent',
    discountValue: '0',
    lines: amounts.map(({ line, amount }) => ({ ...contentOf(line), quantity: '1', unitPrice: minorToDecimal(amount, exponent), discountPercent: '0' })),
    lineIds: amounts.map(({ line }) => line.id)
  };
}

/** Is the taxable amount of every VAT group exactly what is left of it? */
function gives(left: TaxLeft[], content: Content & { currency: string }, open: { line: Line }[]) {
  try {
    const lines = content.lines.map((line, index) => ({ ...line, ...vatOf(open[index].line) }));
    const groups = calculateDocument({ ...content, lines }).taxes.filter((group) => group.taxable > 0);
    return groups.length === left.length && groups.every((group) => left.some((other) => sameGroup(group, other) && group.taxable === other.taxable));
  } catch (error) {
    // The discount that is left is larger than the lines, or below zero.
    if (error instanceof RangeError) return false;
    throw error;
  }
}

const QUANTITY_SCALE = 4;
type Group = Pick<TaxLeft, 'category' | 'rate' | 'reasonCode'>;
const groupOf = (line: Line): Group => ({ category: line.taxCategory, rate: line.taxRate, reasonCode: line.taxReasonCode ?? '' });
const sameGroup = (a: Group, b: Group) => a.category === b.category && Number(a.rate) === Number(b.rate) && a.reasonCode === b.reasonCode;
const vatOf = ({ taxRate, taxCategory, taxReasonCode, taxReason }: Line) => ({ taxRate, taxCategory, taxReasonCode, taxReason });
const contentOf = ({ productId, name, nameEn, description, unit, taxRateId }: Line) => ({ productId, name, nameEn, description, unit, taxRateId });
