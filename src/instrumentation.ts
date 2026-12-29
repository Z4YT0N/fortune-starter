/** Runs once when the server starts. A wrong environment or an unsafe database login stops it here. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { start } = await import('./core/start');
  await start();
}

export async function onRequestError(error: unknown, request: { path: string; method: string }, context: { routePath: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { log } = await import('./core/log');
  log.error({ err: error, path: request.path.split('?')[0], method: request.method, route: context.routePath }, 'request failed');
}
