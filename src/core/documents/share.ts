import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/config/env';

type Target = { orgId: string; type: string; id: string };
const DAYS = 90;

const sign = (body: string) => createHmac('sha256', `share:${env().AUTH_SECRET}`).update(body).digest('base64url');

/** A link that opens one document without signing in, for sending to a customer. It expires. */
export function shareLink({ orgId, type, id }: Target): string {
  const expires = Math.floor(Date.now() / 1000) + DAYS * 86_400;
  const body = Buffer.from([orgId, type, id, expires].join('|')).toString('base64url');
  return `${env().APP_URL}/api/share/${body}.${sign(body)}`;
}

/** Null when the link was changed or is too old. */
export function openShareLink(token: string): Target | null {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [orgId, type, id, expires] = Buffer.from(body, 'base64url').toString().split('|');
  return Number(expires) > Date.now() / 1000 ? { orgId, type, id } : null;
}
