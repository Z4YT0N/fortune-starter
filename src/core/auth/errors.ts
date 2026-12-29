import type { ActionResult } from '../context/define-action';

export type AuthError = { code?: string; status?: number } | null | undefined;

/** The library's error codes in the form our forms understand. Unknown ones are never shown raw. */
export function toResult(error: AuthError): ActionResult<null> {
  if (!error) return { ok: true, data: null };
  if (error.status === 429 || error.code === 'RATE_LIMITED') return { ok: false, error: 'rate_limited' };
  const known: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: 'wrong_credentials',
    EMAIL_NOT_VERIFIED: 'email_not_verified',
    ACCOUNT_DISABLED: 'account_disabled',
    INVALID_TOKEN: 'link_invalid',
    TOKEN_EXPIRED: 'link_invalid',
    INVALID_CODE: 'wrong_code',
    INVALID_BACKUP_CODE: 'wrong_code',
    INVALID_PASSWORD: 'wrong_password',
    ACCOUNT_TEMPORARILY_LOCKED: 'rate_limited'
  };
  return { ok: false, error: known[error.code ?? ''] ?? 'unexpected' };
}
