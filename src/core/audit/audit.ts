import 'server-only';
import type { Tx } from '../db/client';
import { auditLog, type AuditChanges } from './schema';

export type Actor = { orgId: string; userId?: string | null; userName: string; userEmail?: string | null; ipAddress?: string | null };

export type AuditEntry = {
  /** `<entity>.<verb>` in the past tense: `invoice.issued`. Its text is `audit.actions.<action>`. */
  action: string;
  entity: { type: string; id?: string; label?: string | null };
  changes?: AuditChanges;
};

/** Writes the log entry in the same transaction as the change it describes: both happen or neither. */
export async function audit(tx: Tx, actor: Actor, entry: AuditEntry) {
  await tx.insert(auditLog).values({
    orgId: actor.orgId,
    actorId: actor.userId ?? null,
    actorName: actor.userName,
    actorEmail: actor.userEmail,
    action: entry.action,
    entityType: entry.entity.type,
    entityId: entry.entity.id,
    entityLabel: entry.entity.label,
    changes: entry.changes && Object.keys(entry.changes).length ? entry.changes : null,
    ipAddress: actor.ipAddress
  });
}

const IGNORED = new Set(['id', 'orgId', 'createdAt', 'updatedAt', 'createdBy', 'searchText']);

/** The fields that differ between two versions of a row. */
export function changesBetween(before: Record<string, unknown>, after: Record<string, unknown>): AuditChanges {
  const changes: AuditChanges = {};
  for (const key of Object.keys(after)) {
    if (IGNORED.has(key)) continue;
    const from = before[key] ?? null;
    const to = after[key] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = { from, to };
  }
  return changes;
}
