/** An exact decimal: `units` divided by ten to the power of `scale`. No floating point anywhere. */
export type Decimal = { units: bigint; scale: number };

const PATTERN = /^(-?)(\d{1,30})(?:\.(\d{1,20}))?$/;

export function parseDecimal(value: string): Decimal {
  const match = PATTERN.exec(value.trim());
  if (!match) throw new RangeError(`Not a decimal number: "${value}"`);
  const fraction = match[3] ?? '';
  const units = BigInt(match[2] + fraction);
  return { units: match[1] ? -units : units, scale: fraction.length };
}

export const isDecimal = (value: string) => PATTERN.test(value.trim());

/** Division rounded half away from zero ("half up"), the rule in ZATCA's XML standard, section 10. */
export function divideRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError('Denominator must be positive');
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const rounded = (absolute * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** Rounds a decimal to an integer number of minor units. */
export function toMinor(value: Decimal, exponent: number): bigint {
  const shift = exponent - value.scale;
  return shift >= 0 ? value.units * 10n ** BigInt(shift) : divideRound(value.units, 10n ** BigInt(-shift));
}

export const multiply = (a: Decimal, b: Decimal): Decimal => ({ units: a.units * b.units, scale: a.scale + b.scale });

/** `amount` times a percentage, rounded once. */
export const percentOf = (amount: bigint, percent: Decimal): bigint =>
  divideRound(amount * percent.units, 100n * 10n ** BigInt(percent.scale));

/** Database and interface use plain numbers. This refuses the ones a number cannot hold exactly. */
export function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError('Amount is too large');
  }
  return Number(value);
}

/** Minor units as a plain decimal string: 123456 with two digits is "1234.56". */
export function minorToDecimal(amount: number | bigint, exponent: number): string {
  const value = BigInt(amount);
  const digits = (value < 0n ? -value : value).toString().padStart(exponent + 1, '0');
  const split = digits.length - exponent;
  return (value < 0n ? '-' : '') + digits.slice(0, split) + (exponent ? `.${digits.slice(split)}` : '');
}
