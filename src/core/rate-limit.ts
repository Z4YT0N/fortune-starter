import 'server-only';
import { sql } from 'drizzle-orm';
import { rawDb } from './db/client';
import { AppError } from './errors';

/**
 * Counts one attempt and fails when there were more than `max` in the window. Kept in the database, so
 * it holds across server processes. Sign-in has its own limits in `src/core/auth/auth.ts`.
 */
export async function limitRate(key: string, max: number, windowSeconds: number) {
  const now = Date.now();
  const { rows } = await rawDb().execute<{ count: number }>(sql`
    insert into rate_limits as r (key, count, last_request) values (${`app:${key}`}, 1, ${now})
    on conflict (key) do update set
      count = case when r.last_request < ${now - windowSeconds * 1000} then 1 else r.count + 1 end,
      last_request = case when r.last_request < ${now - windowSeconds * 1000} then ${now} else r.last_request end
    returning count`);
  if (rows[0].count > max) throw new AppError('rate_limited');
}
