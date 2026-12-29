import 'server-only';
import { sql } from 'drizzle-orm';
import { assertNoOpenTransaction, rawDb } from './db/client';
import { AppError } from './errors';

/**
 * Counts one attempt and fails when there were more than `max` in the window. Kept in the database, so it holds
 * across server processes, and outside any transaction, so an attempt that fails still counts. In an action, use
 * the `limit` option.
 */
export async function limitRate(key: string, max: number, windowSeconds: number) {
  assertNoOpenTransaction('limitRate');
  const { rows } = await rawDb().execute<{ count: number }>(sql`
    insert into rate_counters as r (key, count) values (${key}, 1)
    on conflict (key) do update set
      count = case when r.started_at < now() - make_interval(secs => ${windowSeconds}) then 1 else r.count + 1 end,
      started_at = case when r.started_at < now() - make_interval(secs => ${windowSeconds}) then now() else r.started_at end
    returning count`);
  if (rows[0].count > max) throw new AppError('rate_limited');
}

export const deleteOldCounters = () => rawDb().execute(sql`delete from rate_counters where started_at < now() - interval '1 day'`);
