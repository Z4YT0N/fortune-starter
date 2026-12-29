import 'server-only';
import { env } from '@/config/env';
import { AppError, toAppError } from '../errors';
import { log } from '../log';
import { getContext, type Context } from './context';

type RouteArgs = { params: Promise<Record<string, string>> };

const STATUS: Record<string, number> = { signed_out: 401, forbidden: 403, not_found: 404, rate_limited: 429 };

export function errorResponse(error: unknown) {
  const known = toAppError(error);
  if (!known) log.error({ err: error }, 'route failed');
  const code = known?.code ?? 'unexpected';
  return Response.json({ error: code }, { status: known ? (STATUS[code] ?? 400) : 500 });
}

/** Browsers send Origin with every request that can change something. Refuse the ones from other sites. */
function assertSameOrigin(request: Request) {
  if (request.method === 'GET' || request.method === 'HEAD') return;
  if (request.headers.get('origin') !== new URL(env().APP_URL).origin) throw new AppError('forbidden');
}

/** Route handler for signed-in people. `permission: null` means any member. */
export function defineRoute(
  options: { permission: string | null },
  handler: (args: { request: Request; ctx: Context; params: Record<string, string> }) => Promise<Response>
) {
  return async function route(request: Request, args: RouteArgs) {
    try {
      assertSameOrigin(request);
      const ctx = await getContext();
      if (!ctx) throw new AppError('signed_out');
      if (options.permission && !ctx.can(options.permission)) throw new AppError('forbidden');
      return await handler({ request, ctx, params: await args.params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/**
 * Route handler without sign-in: webhooks, health checks, scheduled calls. `because` says how the caller
 * is trusted, and makes the choice visible in review.
 */
export function definePublicRoute(
  options: { because: string },
  handler: (args: { request: Request; params: Record<string, string> }) => Promise<Response>
) {
  return async function route(request: Request, args: RouteArgs) {
    try {
      return await handler({ request, params: await args.params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
