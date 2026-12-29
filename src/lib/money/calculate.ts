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
  /** For a credit note: what earlier credit notes left of its invoice. See rule 5 below. */
  left?: TaxLeft[];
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

export type TaxLeft = Omit<TaxGroup, 'reason'>;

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
 *  4. Total = taxable + VAT. Into the base currency each group is converted, and the totals are the sums.
 *  5. The VAT of a credit note is what is left of the invoice's VAT, less the VAT of what is still left afterwards. That
 *     is the rounded product to within one unit, and all credit notes together never miss the invoice.
 */
export function calculateDocument(input: DocumentInput): DocumentTotals {
  const exponent = currencyExponent(input.currency);
  const groups = new Map<string, { line: LineInput; net: bigint }>();

  const lines = input.lines.map((line) => {
    const gross = toMinor(multiply(parseDecimal(line.quantity), parseDecimal(line.unitPrice)), exponent);
    const discount = percentOf(gross, parseDecimal(line.discountPercent || '0'));
    const net = gross - discount;
    const key = keyOf(line.taxCategory, line.taxRate, line.taxReasonCode);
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

  let taxTotal = 0n;
  let taxTotalBase = 0n;
  let taxableTotalBase = 0n;
  const taxes = ordered.map(({ line }, index): TaxGroup => {
    const taxable = taxables[index];
    const left = input.left?.find((group) => keyOf(group.category, group.rate, group.reasonCode) === keyOf(line.taxCategory, line.taxRate, line.taxReasonCode));
    const after = left && BigInt(left.taxable) - taxable;
    const vatOf = (amount: bigint) => percentOf(amount, parseDecimal(line.taxRate));
    const tax = after === undefined ? vatOf(taxable) : BigInt(left!.tax) - vatOf(after);
    const taxableBase = after === undefined ? toBase(taxable) : BigInt(left!.taxableBase) - toBase(after);
    const taxBase = after === undefined ? toBase(tax) : BigInt(left!.taxBase) - toBase(vatOf(after));
    taxTotal += tax;
    taxTotalBase += taxBase;
    taxableTotalBase += taxableBase;
    return {
      category: line.taxCategory,
      rate: line.taxRate,
      reasonCode: line.taxReasonCode ?? '',
      reason: line.taxReason ?? null,
      taxable: toSafeNumber(taxable),
      tax: toSafeNumber(tax),
      taxableBase: toSafeNumber(taxableBase),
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
    totalBase: toSafeNumber(taxableTotalBase + taxTotalBase)
  };
}

const keyOf = (category: string, rate: string, reasonCode?: string | null) => `${category}|${Number(rate)}|${reasonCode ?? ''}`;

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
