/** Digits after the decimal point. Keep in step with `app.currency_exponent()` in the database. */
const EXPONENTS: Record<string, number> = { KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3, IQD: 3, LYD: 3, JPY: 0, KRW: 0 };

export const currencyExponent = (currency: string) => EXPONENTS[currency] ?? 2;

/** Offered in forms. Any ISO 4217 code works in the calculations. */
export const CURRENCIES = ['SAR', 'AED', 'KWD', 'BHD', 'OMR', 'QAR', 'EGP', 'USD', 'EUR', 'GBP'] as const;
