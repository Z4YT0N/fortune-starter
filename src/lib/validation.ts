import { z } from 'zod';
import { isDecimal } from './money/decimal';
import { cleanText, normalizeEmail, normalizeNumber } from './text';
import { isDay } from './dates';

/**
 * Validation messages are keys under `validation.*`, translated where they are shown. Forms and server
 * actions share the same schemas; import `z` from here so every schema speaks in keys.
 */
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        return issue.input === undefined || issue.input === null || issue.input === '' ? 'required' : 'invalid';
      case 'too_small':
        return issue.origin === 'string' ? (Number(issue.minimum) <= 1 ? 'required' : 'too_short') : issue.origin === 'array' ? 'required' : 'too_low';
      case 'too_big':
        return issue.origin === 'string' ? 'too_long' : 'too_high';
      case 'invalid_format':
        // Nothing chosen or typed is a missing value, not a wrong one.
        return issue.input === '' ? 'required' : issue.format === 'email' ? 'email' : 'invalid';
      default:
        return 'invalid';
    }
  }
});

export { z };

/** Text fields, cleaned of invisible characters. Empty optional text is stored as null. */
export const text = (max = 200) => z.string().transform(cleanText).pipe(z.string().min(1).max(max));
export const optionalText = (max = 200) =>
  z
    .string()
    .nullish()
    .transform((value) => cleanText(value ?? '') || null)
    .pipe(z.string().max(max).nullable());

export const email = () => z.string().transform(normalizeEmail).pipe(z.email().max(200));
export const optionalEmail = () =>
  z
    .string()
    .nullish()
    .transform((value) => normalizeEmail(value ?? '') || null)
    .pipe(z.email().max(200).nullable());

/** Phone numbers are kept as typed apart from spaces and digits: international forms differ too much. */
export const optionalPhone = () =>
  z
    .string()
    .nullish()
    .transform((value) => normalizeNumber(value ?? '').replace(/[()-]/g, '') || null)
    .pipe(
      z
        .string()
        .regex(/^\+?\d{7,15}$/, 'phone')
        .nullable()
    );

export const password = () => z.string().min(10, 'password_short').max(128);

/** A non-negative exact decimal kept as text, for example a price or a quantity. */
export const decimal = (options: { scale?: number; max?: number; positive?: boolean } = {}) => {
  const { scale = 4, max = 999_999_999, positive = false } = options;
  return z
    .string()
    .transform(normalizeNumber)
    .superRefine((value, ctx) => {
      const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
      if (!value) return fail('required');
      if (!isDecimal(value)) return fail('number');
      if ((value.split('.')[1] ?? '').length > scale) return fail('decimals');
      if (Number(value) < 0 || (positive && Number(value) === 0)) return fail('too_low');
      if (Number(value) > max) return fail('too_high');
    });
};

export const day = () => z.string().refine(isDay, 'date');
export const optionalDay = () =>
  z
    .string()
    .nullish()
    .transform((value) => value || null)
    .refine((value) => value === null || isDay(value), 'date');

export const id = () => z.uuid();
/** Selected rows of a bulk action. */
export const ids = () => z.array(z.uuid()).min(1).max(500);

/** First message per field, for showing next to the inputs. Nested paths look like `lines[0].name`. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.reduce<string>((all, part) => (typeof part === 'number' ? `${all}[${part}]` : all ? `${all}.${String(part)}` : String(part)), '');
    fields[path] ??= issue.message;
  }
  return fields;
}

/** For ids in the address: anything else would make the database complain instead of answering "not found". */
export const isId = (value: string) => z.uuid().safeParse(value).success;
