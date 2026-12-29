import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/client';
import { notifications } from './schema';

type Notice = {
  /** Text: `notifications.types.<type>`. */
  type: string;
  params?: Record<string, string | number>;
  href?: string;
  /** Not told: usually the person who caused it. */
  except?: string;
};

/** Tells everybody in the organisation who holds a permission. */
export async function notifyHolders(tx: Tx, orgId: string, permission: string, notice: Notice) {
  const { rows } = await tx.execute<{ id: string }>(sql`select app.members_with(${permission}) as id`);
  const audience = rows.map((row) => row.id).filter((id) => id !== notice.except);
  if (!audience.length) return;
  await tx.insert(notifications).values(
    audience.map((userId) => ({ orgId, userId, type: notice.type, params: notice.params ?? {}, href: notice.href }))
  );
}
