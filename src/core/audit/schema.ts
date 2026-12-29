import { sql } from 'drizzle-orm';
import { bigint, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, orgId } from '../db/columns';
import { can, isMember, tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

export type AuditChanges = Record<string, { from?: unknown; to?: unknown }>;

/** Append only: a trigger rejects update and delete for every role, including the owner. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    orgId: orgId().references(() => organisations.id),
    actorId: uuid('actor_id'),
    /** Kept as text so the log still reads correctly after a person is renamed. */
    actorName: text('actor_name').notNull(),
    /** People choose their own name, not their address: this says who it really was. */
    actorEmail: text('actor_email'),
    /** `<entity>.<verb>`, for example `invoice.issued`. */
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    entityLabel: text('entity_label'),
    changes: jsonb('changes').$type<AuditChanges>(),
    ipAddress: text('ip_address'),
    createdAt: createdAt()
  },
  (t) => [
    index('audit_log_org_time_idx').on(t.orgId, t.createdAt.desc()),
    index('audit_log_entity_idx').on(t.orgId, t.entityType, t.entityId),
    ...tenantPolicies('audit_log', {
      read: can('audit.read'),
      insert: sql`${isMember} and (actor_id = (select app.user_id()) or (select app.is_system()))`
    })
  ]
);
