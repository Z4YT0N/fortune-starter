import { sql } from 'drizzle-orm';
import { bigint, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId } from '../db/columns';
import { tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

/**
 * A file belongs to a record. Access follows that record: `scope` is a permission area, so a file with
 * scope `customers` needs `customers.read` to open and `customers.write` to add or remove. The special
 * scope `organisation` (the logo) is readable by every member and managed with `settings.manage`.
 */
export const files = pgTable(
  'files',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    scope: text('scope').notNull(),
    entityId: uuid('entity_id').notNull(),
    /** What the store called this content when it was checked. Another version of it is not served. */
    storageVersion: text('storage_version'),
    storageKey: text('storage_key').notNull().unique(),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    /** Null until the content has arrived and been checked. */
    readyAt: timestamp('ready_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    createdAt: createdAt()
  },
  (t) => [
    index('files_entity_idx').on(t.orgId, t.scope, t.entityId),
    ...tenantPolicies('files', {
      read: sql`case when scope = 'organisation' then app.is_member() else app.can(scope || '.read') end`,
      insert: sql`case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end`,
      update: sql`case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end`,
      delete: sql`case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end`
    })
  ]
);
