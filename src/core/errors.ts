/**
 * An expected failure. `code` is a key under `errors.*` in the messages, so the person sees it in their
 * own language. Anything else that is thrown is a bug: it is logged and shown as `errors.unexpected`.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, string | number> = {},
    readonly fields?: Record<string, string>
  ) {
    super(code);
    this.name = 'AppError';
  }
}

/**
 * Codes the database raises only when our own code is wrong. Nobody can act on them, so they are logged and
 * shown as an unexpected error.
 */
export const PROGRAMMING_ERRORS = new Set([
  'base_currency_locked',
  'counter_locked',
  'invoice_locked_field',
  'invoice_must_start_as_draft',
  'issue_time_invalid',
  'payment_currency',
  'qr_invalid'
]);

type PgError = { code?: string; message?: string; constraint?: string; cause?: unknown };

/** Translates errors raised by the database: our own trigger codes and the common constraint failures. */
export function toAppError(error: unknown): AppError | null {
  let current = error as PgError | undefined;
  while (current && !(current instanceof AppError) && current.cause) current = current.cause as PgError;
  if (current instanceof AppError) return current;
  switch (current?.code) {
    case 'P0001':
      return PROGRAMMING_ERRORS.has(current.message ?? '') ? null : new AppError(current.message ?? 'unexpected');
    case '42501':
      return new AppError('forbidden');
    case '23505':
      return new AppError(`duplicate`, {}, DUPLICATE_FIELDS[current.constraint ?? '']);
    case '23503':
      return new AppError('in_use');
    case '40001':
    case '40P01':
      return new AppError('try_again');
    default:
      return null;
  }
}

/** Unique constraints that belong to one form field. */
const DUPLICATE_FIELDS: Record<string, Record<string, string> | undefined> = {
  products_org_sku_key: { sku: 'duplicate' },
  roles_org_name_key: { name: 'duplicate' },
  saved_views_name_key: { name: 'duplicate' }
};
