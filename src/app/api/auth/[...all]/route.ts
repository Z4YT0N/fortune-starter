import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/core/auth/auth';

/**
 * The endpoints of the auth library that this app uses. It has many more, for example to change a profile or list
 * the tokens of all sessions; those would go around our own checks and the audit log, so they do not exist here.
 * The library does its own origin check, rate limits and session handling.
 */
const ALLOWED = new Set([
  'POST /sign-in/email',
  'POST /sign-out',
  'POST /request-password-reset',
  'POST /reset-password',
  'GET /verify-email',
  'POST /change-password',
  'POST /two-factor/enable',
  'POST /two-factor/disable',
  'POST /two-factor/verify-totp',
  'POST /two-factor/verify-backup-code'
]);

const handler = (request: Request) => {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, '');
  if (!ALLOWED.has(`${request.method} ${path}`)) return Response.json({ error: 'not_found' }, { status: 404 });
  return toNextJsHandler(auth()).POST(request);
};
export { handler as GET, handler as POST };
