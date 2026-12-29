import 'server-only';
import { inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { calculateDocument, currencyExponent, trimDecimal, type DocumentTotals, type TaxLeft } from '@/lib/money';
import type { Tx } from '../db/client';
import { AppError } from '../errors';
import type { documentInput } from './input';
import { taxRates } from './schema';

type Priced = { lines: ReturnType<typeof rows>; totals: Omit<DocumentTotals, 'lines' | 'taxes'>; taxes: DocumentTotals['taxes'] };
type Values = Pick<z.output<typeof documentInput>, 'currency' | 'discountType' | 'discountValue' | 'lines'>;

type Rate = Pick<typeof taxRates.$inferSelect, 'rate' | 'category' | 'reasonCode' | 'reason'>;
type StoredLine = { taxRateId: string; taxRate: string; taxCategory: Rate['category']; taxReasonCode: string | null; taxReason: string | null };

/** The rates a finished document was made with, whatever the settings say today. */
export const ratesUsedBy = (lines: StoredLine[]) =>
  new Map<string, Rate>(
    lines.map((line) => [line.taxRateId, { rate: line.taxRate, category: line.taxCategory, reasonCode: line.taxReasonCode, reason: line.taxReason }])
  );

const rows = (values: Values, rates: Map<string, Rate>, results: DocumentTotals['lines']) =>
  values.lines.map((line, index) => {
    const rate = rates.get(line.taxRateId)!;
    return {
      ...line,
      ...results[index],
      position: index + 1,
      taxRate: rate.rate,
      taxCategory: rate.category,
      taxReasonCode: rate.reasonCode,
      taxReason: rate.reason
    };
  });

/**
 * Turns typed values into the rows to store. Rates come from the database, amounts from the calculator. A
 * credit note passes the rates of its invoice, because it returns the VAT that was charged then, and what is left of it.
 */
export async function priceDocument(
  tx: Tx,
  values: Values,
  base: { currency: string; exchangeRate: string },
  credit?: { rates: Map<string, Rate>; left: TaxLeft[] }
): Promise<Priced> {
  const found = await tx
    .select()
    .from(taxRates)
    .where(
      inArray(
        taxRates.id,
        values.lines.map((line) => line.taxRateId)
      )
    );
  const rates = new Map<string, Rate>([...found.map((rate) => [rate.id, rate] as const), ...(credit?.rates ?? [])]);
  if (values.lines.some((line) => !rates.has(line.taxRateId))) throw new AppError('tax_rate_missing');
  if (values.discountType === 'amount' && (trimDecimal(values.discountValue).split('.')[1] ?? '').length > currencyExponent(values.currency)) {
    throw new AppError('invalid_input', {}, { discountValue: 'decimals' });
  }
  try {
    const { lines, taxes, ...totals } = calculateDocument({
      currency: values.currency,
      baseCurrency: base.currency,
      exchangeRate: base.exchangeRate,
      left: credit?.left,
      discountType: values.discountType,
      discountValue: values.discountValue,
      lines: values.lines.map((line) => {
        const rate = rates.get(line.taxRateId)!;
        return { ...line, taxRate: rate.rate, taxCategory: rate.category, taxReasonCode: rate.reasonCode, taxReason: rate.reason };
      })
    });
    return { lines: rows(values, rates, lines), taxes, totals };
  } catch (error) {
    if (error instanceof RangeError) throw new AppError('invalid_input', {}, { discountValue: 'too_high' });
    throw error;
  }
}
