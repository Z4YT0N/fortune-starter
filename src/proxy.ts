import { NextResponse, type NextRequest } from 'next/server';

/**
 * Security headers and a request id. No access decisions here: pages, actions and routes check for
 * themselves, so a path that this matcher misses is never left open.
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const development = process.env.NODE_ENV === 'development';
  const storage = process.env.S3_ENDPOINT ? new URL(process.env.S3_ENDPOINT).origin : '';
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    // Component libraries set inline style attributes for positions and sizes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${storage}${development ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'self'",
    "frame-ancestors 'self'"
  ].join('; ');

  const headers = new Headers(request.headers);
  const requestId = crypto.randomUUID();
  headers.set('x-nonce', nonce);
  headers.set('x-request-id', requestId);
  headers.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  headers.set('content-security-policy', policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  response.headers.set('x-request-id', requestId);
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('x-frame-options', 'SAMEORIGIN');
  response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https') {
    response.headers.set('strict-transport-security', 'max-age=31536000');
  }
  return response;
}

export const config = {
  matcher: [{ source: '/((?!_next/static|_next/image|fonts/|brand/|api/documents|api/files).*)' }]
};
