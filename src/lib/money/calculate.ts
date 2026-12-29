import { currencyExponent } from './currency';
import { divideRound, multiply, parseDecimal, percentOf, toMinor, toSafeNumber } from './decimal';

export type TaxCategory = 'S' | 'Z' | 'E' | 'O';

export type LineInput = {
  quantity: string;
  unitPrice: string;
  discountPercent?: string;
  taxRate: string;
  taxCategory: TaxCategory;
  taxReasonCode?: string | null;
  taxReason?: string | null;
};

export type DocumentInput = {
  currency: string;
  lines: LineInput[];
  discountType?: 'percent' | 'amount';
  discountValue?: string;
  /** Currency of the books. VAT is also reported in it. Defaults to the document currency. */
  baseCurrency?: string;
  /** Base currency units for one unit of the document currency. */
  exchangeRate?: string;
};

export type LineResult = { discountAmount: number; net: number; taxAmount: number };

export type TaxGroup = {
  category: TaxCategory;
  rate: string;
  reasonCode: string;
  reason: string | null;
  taxable: number;
  tax: number;
  taxableBase: number;
  taxBase: number;
};

export type DocumentTotals = {
  lines: LineResult[];
  taxes: TaxGroup[];
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  taxTotal: number;
  total: number;
  taxTotalBase: number;
  totalBase: number;
};

/**
 * The one place where a document is priced. The form preview, the server and the printed page all use it,
 * and the database checks the result again before an invoice is issued.
 *
 * Order of rounding (all half up, to the currency's minor unit), after EN 16931 and ZATCA:
 *  1. Line: gross = round(quantity x price); discount = round(gross x percent); net = gross - discount.
 *  2. Document discount, shared over the VAT groups in proportion to their nets. The units lost to
 *     rounding go to the largest remainders; a tie goes to the earlier group.
 *  3. VAT per group = round(taxable x rate). Never the sum of the VAT printed on the lines.
 *  4. Total = taxable + VAT. In the base currency VAT is converted per group, and the taxable total once.
 */
export function calculateDocument(input: DocumentInput): DocumentTotals {
  const exponent = currencyExponent(input.currency);
  const groups = new Map<string, { line: LineInput; net: bigint }>();

  const lines = input.lines.map((line) => {
    const gross = toMinor(multiply(parseDecimal(line.quantity), parseDecimal(line.unitPrice)), exponent);
    const discount = percentOf(gross, parseDecimal(line.discountPercent || '0'));
    const net = gross - discount;
    const key = `${line.taxCategory}|${Number(line.taxRate)}|${line.taxReasonCode ?? ''}`;
    const group = groups.get(key);
    if (group) group.net += net;
    else groups.set(key, { line, net });
    return { discount, net, tax: percentOf(net, parseDecimal(line.taxRate)) };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.net, 0n);
  const discountValue = parseDecimal(input.discountValue || '0');
  const discountTotal = input.discountType === 'amount' ? toMinor(discountValue, exponent) : percentOf(subtotal, discountValue);
  if (discountTotal < 0n || discountTotal > subtotal) throw new RangeError('discount_out_of_range');

  const ordered = [...groups.values()];
  const shares = allocate(
    discountTotal,
    ordered.map((group) => group.net)
  );

  const baseCurrency = input.baseCurrency ?? input.currency;
  const rate = parseDecimal(input.exchangeRate || '1');
  const baseShift = currencyExponent(baseCurrency) - exponent;
  const toBase = (amount: bigint) =>
    baseShift >= 0
      ? divideRound(amount * rate.units * 10n ** BigInt(baseShift), 10n ** BigInt(rate.scale))
      : divideRound(amount * rate.units, 10n ** BigInt(rate.scale - baseShift));

  const taxableTotal = subtotal - discountTotal;
  const taxables = ordered.map((group, index) => group.net - shares[index]);
  // Converted once and then shared, so the groups add up to the total in the books as well.
  const taxablesBase = allocate(toBase(taxableTotal), taxables);

  let taxTotal = 0n;
  let taxTotalBase = 0n;
  const taxes = ordered.map(({ line }, index): TaxGroup => {
    const taxable = taxables[index];
    const tax = percentOf(taxable, parseDecimal(line.taxRate));
    const taxBase = toBase(tax);
    taxTotal += tax;
    taxTotalBase += taxBase;
    return {
      category: line.taxCategory,
      rate: line.taxRate,
      reasonCode: line.taxReasonCode ?? '',
      reason: line.taxReason ?? null,
      taxable: toSafeNumber(taxable),
      tax: toSafeNumber(tax),
      taxableBase: toSafeNumber(taxablesBase[index]),
      taxBase: toSafeNumber(taxBase)
    };
  });

  return {
    lines: lines.map((line) => ({
      discountAmount: toSafeNumber(line.discount),
      net: toSafeNumber(line.net),
      taxAmount: toSafeNumber(line.tax)
    })),
    taxes,
    subtotal: toSafeNumber(subtotal),
    discountTotal: toSafeNumber(discountTotal),
    taxableTotal: toSafeNumber(taxableTotal),
    taxTotal: toSafeNumber(taxTotal),
    total: toSafeNumber(taxableTotal + taxTotal),
    taxTotalBase: toSafeNumber(taxTotalBase),
    totalBase: toSafeNumber(toBase(taxableTotal) + taxTotalBase)
  };
}

/** Splits `amount` in proportion to `weights` so that the parts add up to it exactly. */
export function allocate(amount: bigint, weights: bigint[]): bigint[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  if (total === 0n) return weights.map(() => 0n);
  const parts = weights.map((weight) => (amount * weight) / total);
  let left = amount - parts.reduce((sum, part) => sum + part, 0n);
  const byRemainder = weights
    .map((weight, index) => ({ index, remainder: (amount * weight) % total }))
    .toSorted((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
  for (const { index } of byRemainder) {
    if (left === 0n) break;
    parts[index] += 1n;
    left -= 1n;
  }
  return parts;
}
