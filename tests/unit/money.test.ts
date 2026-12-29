import { describe, expect, it } from 'vitest';
import { allocate, amountInWords, calculateDocument, divideRound, formatAmount, minorToDecimal, parseDecimal, type LineInput } from '@/lib/money';

const line = (quantity: string, unitPrice: string, extra: Partial<LineInput> = {}): LineInput => ({
  quantity,
  unitPrice,
  taxRate: '15',
  taxCategory: 'S',
  ...extra
});

describe('decimals', () => {
  it('rounds half up, away from zero', () => {
    expect([5n, 15n, 14n, -5n, -15n].map((n) => divideRound(n, 10n))).toEqual([1n, 2n, 1n, -1n, -2n]);
  });

  it('refuses anything that is not a plain decimal', () => {
    for (const bad of ['', '1,000', '1e5', 'NaN', '٣', '1.', '.5', '--1']) expect(() => parseDecimal(bad)).toThrow();
  });

  it('writes minor units as decimals', () => {
    expect(minorToDecimal(5, 2)).toBe('0.05');
    expect(minorToDecimal(-123456, 2)).toBe('-1234.56');
    expect(minorToDecimal(1234, 3)).toBe('1.234');
    expect(minorToDecimal(1234, 0)).toBe('1234');
  });
});

describe('calculateDocument', () => {
  it('has no floating point error', () => {
    // 1.005 x 100 is 100.49999999999999 in floating point.
    expect(calculateDocument({ currency: 'SAR', lines: [line('1', '1.005')] }).subtotal).toBe(101);
    expect(calculateDocument({ currency: 'SAR', lines: [line('3', '0.1')] }).subtotal).toBe(30);
  });

  it('takes VAT from the group total, not from the sum of the lines', () => {
    const result = calculateDocument({ currency: 'SAR', lines: [line('1', '0.10'), line('1', '0.10'), line('1', '0.10')] });
    expect(result.lines.map((l) => l.taxAmount)).toEqual([2, 2, 2]);
    expect(result.taxTotal).toBe(5); // round(0.30 x 15%) = 0.045 -> 0.05
    expect(result.total).toBe(35);
  });

  it('shares a document discount over VAT groups without losing a halala', () => {
    const result = calculateDocument({
      currency: 'SAR',
      discountType: 'amount',
      discountValue: '10',
      lines: [
        line('1', '33.33'),
        line('1', '33.33', { taxRate: '0', taxCategory: 'Z', taxReasonCode: 'VATEX-SA-32', taxReason: 'Export' }),
        line('1', '33.34', { taxRate: '0', taxCategory: 'E', taxReasonCode: 'VATEX-SA-29', taxReason: 'Finance' })
      ]
    });
    expect(result.taxes.map((t) => t.taxable)).toEqual([3000, 3000, 3000]);
    expect(result.taxes.reduce((sum, t) => sum + t.taxable, 0)).toBe(result.taxableTotal);
    expect(result.taxTotal).toBe(450);
    expect(result.total).toBe(9450);
  });

  it('applies line discount before document discount', () => {
    const result = calculateDocument({
      currency: 'SAR',
      discountValue: '5',
      lines: [line('2', '99.99', { discountPercent: '12.5' })]
    });
    expect(result.lines[0]).toEqual({ discountAmount: 2500, net: 17498, taxAmount: 2625 });
    expect(result.discountTotal).toBe(875);
    expect(result.taxableTotal).toBe(16623);
    expect(result.taxTotal).toBe(2493);
    expect(result.total).toBe(19116);
  });

  it('reports VAT in the base currency', () => {
    const result = calculateDocument({
      currency: 'USD',
      baseCurrency: 'SAR',
      exchangeRate: '3.75',
      lines: [line('1', '100')]
    });
    expect(result).toMatchObject({ taxTotal: 1500, taxTotalBase: 5625, totalBase: 43125 });
  });

  it('gives credit notes the VAT of the invoice, never a unit more or less, and no part more than a unit off', () => {
    let left = { category: 'S' as const, rate: '15.00', reasonCode: '', taxable: 300, tax: 45, taxableBase: 1125, taxBase: 169 };
    for (let part = 0; part < 100; part++) {
      const { taxes } = calculateDocument({ currency: 'USD', baseCurrency: 'SAR', exchangeRate: '3.75', lines: [line('1', '0.03')], left: [left] });
      // 15% of 0.03 is less than half a unit, so most parts have none.
      expect(taxes[0].tax).toBeGreaterThanOrEqual(0);
      expect(taxes[0].tax).toBeLessThanOrEqual(1);
      left = {
        ...left,
        taxable: left.taxable - taxes[0].taxable,
        tax: left.tax - taxes[0].tax,
        taxableBase: left.taxableBase - taxes[0].taxableBase,
        taxBase: left.taxBase - taxes[0].taxBase
      };
    }
    expect(left).toMatchObject({ taxable: 0, tax: 0, taxableBase: 0, taxBase: 0 });
  });

  it('handles currencies with three decimals and none', () => {
    expect(calculateDocument({ currency: 'KWD', lines: [line('1', '1.2345')] }).subtotal).toBe(1235);
    expect(calculateDocument({ currency: 'JPY', lines: [line('3', '10.5')] }).subtotal).toBe(32);
    const mixed = calculateDocument({ currency: 'KWD', baseCurrency: 'SAR', exchangeRate: '12.2', lines: [line('1', '1')] });
    expect(mixed).toMatchObject({ taxTotal: 150, taxTotalBase: 183 });
  });

  it('refuses a discount larger than the document, or below zero', () => {
    const lines = [line('1', '10')];
    expect(() => calculateDocument({ currency: 'SAR', lines, discountType: 'amount', discountValue: '10.01' })).toThrow('discount_out_of_range');
    expect(() => calculateDocument({ currency: 'SAR', lines, discountValue: '101' })).toThrow('discount_out_of_range');
    expect(() => calculateDocument({ currency: 'SAR', lines, discountValue: '-1' })).toThrow('discount_out_of_range');
  });

  it('keeps every total consistent for many random documents', () => {
    let seed = 42;
    const random = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
    for (let round = 0; round < 500; round++) {
      const lines = Array.from({ length: 1 + random(8) }, () => {
        const zero = random(3) === 0;
        return line(`${1 + random(50)}.${random(1000)}`, `${random(5000)}.${random(10000)}`, {
          discountPercent: `${random(100)}.${random(100)}`,
          ...(zero ? { taxRate: '0', taxCategory: 'Z' as const, taxReason: 'x' } : {})
        });
      });
      const r = calculateDocument({ currency: 'SAR', lines, discountValue: `${random(100)}.${random(100)}` });
      expect(r.lines.reduce((sum, l) => sum + l.net, 0)).toBe(r.subtotal);
      expect(r.taxes.reduce((sum, t) => sum + t.taxable, 0)).toBe(r.taxableTotal);
      expect(r.taxes.reduce((sum, t) => sum + t.tax, 0)).toBe(r.taxTotal);
      expect(r.taxes.every((t) => t.taxable >= 0)).toBe(true);
      expect(r.taxableTotal + r.taxTotal).toBe(r.total);
    }
  });
});

describe('allocate', () => {
  it('gives the spare unit to the largest remainder, then to the earlier part', () => {
    expect(allocate(100n, [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(allocate(10n, [1n, 6n, 3n])).toEqual([1n, 6n, 3n]);
    expect(allocate(5n, [0n, 0n])).toEqual([0n, 0n]);
  });
});

describe('formatAmount', () => {
  it('groups thousands with Western digits', () => {
    expect(formatAmount(123456789, 'SAR')).toBe('1,234,567.89');
    expect(formatAmount(-100000, 'SAR')).toBe('-1,000.00');
    expect(formatAmount(1234567, 'KWD')).toBe('1,234.567');
  });
});

describe('amountInWords', () => {
  const ar = (amount: number) => amountInWords(amount, 'SAR', 'ar');
  it('uses the right Arabic plural', () => {
    expect(ar(100)).toBe('فقط ريال سعودي واحد لا غير');
    expect(ar(200)).toBe('فقط ريالان سعوديان لا غير');
    expect(ar(300)).toBe('فقط ثلاثة ريالات سعودية لا غير');
    expect(ar(1100)).toBe('فقط أحد عشر ريالاً سعودياً لا غير');
    expect(ar(10000)).toBe('فقط مائة ريال سعودي لا غير');
    expect(ar(10200)).toBe('فقط مائة وريالان سعوديان لا غير');
    expect(ar(20000)).toBe('فقط مائتا ريال سعودي لا غير');
    expect(ar(200000)).toBe('فقط ألفا ريال سعودي لا غير');
    expect(ar(20000000)).toBe('فقط مائتا ألف ريال سعودي لا غير');
    expect(ar(115000)).toBe('فقط ألف ومائة وخمسون ريالاً سعودياً لا غير');
  });
  it('keeps the halalas', () => {
    expect(ar(1234575)).toBe('فقط اثنا عشر ألفاً وثلاثمائة وخمسة وأربعون ريالاً سعودياً وخمس وسبعون هللة لا غير');
    expect(ar(5)).toBe('فقط خمس هللات لا غير');
    expect(ar(0)).toBe('فقط صفر ريال سعودي لا غير');
  });
  it('writes English', () => {
    expect(amountInWords(1234575, 'SAR', 'en')).toBe('Twelve thousand three hundred forty-five Saudi riyals and seventy-five halalas only');
    expect(amountInWords(100, 'SAR', 'en')).toBe('One Saudi riyal only');
  });
});
