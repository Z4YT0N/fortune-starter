import { sql } from 'drizzle-orm';
import { definePublicRoute } from '@/core/context/define-route';
import { rawDb } from '@/core/db/client';
import { log } from '@/core/log';

export const dynamic = 'force-dynamic';

/** 200 when the server can do its work, 503 when the database does not answer. */
export const GET = definePublicRoute({ because: 'monitoring needs it, and it reveals nothing' }, async () => {
  try {
    await rawDb().execute(sql`select 1`);
    return Response.json({ status: 'ok' });
  } catch (error) {
    log.error({ err: error }, 'health check failed');
    return Response.json({ status: 'unavailable' }, { status: 503 });
  }
});
