/** Invisible characters that phones and WhatsApp add when Arabic text is copied. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** ٣ and ۳ become 3. People type numbers with whatever keyboard is open. */
export const toWesternDigits = (value: string) =>
  value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');

export const cleanText = (value: string) => value.replace(INVISIBLE, '').trim();

/** The form in which an e-mail address is stored and compared. */
export const normalizeEmail = (value: string) => toWesternDigits(cleanText(value)).replace(/\s/g, '').toLowerCase();

/** Typed number to a plain decimal: "١٬٢٣٤٫٥" to "1234.5". */
export const normalizeNumber = (value: string) => toWesternDigits(cleanText(value)).replace(/[,\s]/g, '');

/** A record's name in the reader's language, falling back to the one that exists. */
export const localName = (row: { name: string; nameEn?: string | null }, locale: string) =>
  locale === 'ar' ? row.name : row.nameEn || row.name;

/**
 * Keeps sizes and ranges inside Arabic text in the order they were typed. The browser would otherwise
 * show 180×120 as 120×180, which is a different product.
 */
export const isolateNumbers = (value: string) =>
  value.replace(/\d[\d.,]*(?:\s?[×xX*/:–-]\s?\d[\d.,]*)+/g, (match) => `\u2066${match}\u2069`);
