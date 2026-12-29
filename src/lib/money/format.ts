import { currencyExponent } from './currency';
import { minorToDecimal } from './decimal';

/** 1234567 halalas as "12,345.67". Western digits in every language, on purpose. */
export function formatAmount(amount: number | bigint, currency: string): string {
  const [whole, fraction] = minorToDecimal(amount, currencyExponent(currency)).split('.');
  const grouped = group(whole);
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

const ARABIC_SYMBOLS: Record<string, string> = {
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
  BHD: 'د.ب',
  OMR: 'ر.ع',
  QAR: 'ر.ق',
  EGP: 'ج.م',
  JOD: 'د.أ'
};

/**
 * Text label of a currency. The new riyal sign (U+20C1) is left out: most fonts and PDF readers still
 * draw it as an empty box.
 */
export const currencyLabel = (currency: string, locale: string) => (locale === 'ar' ? (ARABIC_SYMBOLS[currency] ?? currency) : currency);

/** Percentages and quantities: "15.00" as "15", "2.5000" as "2.5". */
export const trimDecimal = (value: string) => (value.includes('.') ? value.replace(/\.?0+$/, '') : value);

const group = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const formatQuantity = (value: string) => {
  const [whole, fraction] = trimDecimal(value).split('.');
  return fraction ? `${group(whole)}.${fraction}` : group(whole);
};

/** A unit price shows two decimals, and more when more were typed: "1,250.00", "0.0425". */
export const formatPrice = (value: string) => {
  const [whole, fraction = ''] = trimDecimal(value).split('.');
  return `${group(whole)}.${fraction.padEnd(2, '0')}`;
};
