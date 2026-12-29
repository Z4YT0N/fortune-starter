import { sql } from 'drizzle-orm';
import { bigint, boolean, check, jsonb, pgTable, primaryKey, smallint, text } from 'drizzle-orm/pg-core';
import { orgId, updatedAt } from '../db/columns';
import { can, isMember, tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

/** One row per area. The shape and defaults of each area are declared with `defineSettings()`. */
export const settings = pgTable(
  'settings',
  {
    orgId: orgId().references(() => organisations.id),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    updatedAt: updatedAt()
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.key] }),
    ...tenantPolicies('settings', {
      read: isMember,
      insert: can('settings.manage'),
      update: can('settings.manage')
    })
  ]
);

/**
 * One counter per organisation and document kind. The app can change how a number looks, never the
 * number itself: it has no privilege on `last_number`, and a trigger refuses to lower it.
 */
export const documentCounters = pgTable(
  'document_counters',
  {
    orgId: orgId().references(() => organisations.id),
    kind: text('kind').notNull(),
    prefix: text('prefix').notNull(),
    withYear: boolean('with_year').notNull().default(true),
    padding: smallint('padding').notNull().default(5),
    lastNumber: bigint('last_number', { mode: 'number' }).notNull().default(0)
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.kind] }),
    check('document_counters_format', sql`padding between 1 and 10 and prefix ~ '^[A-Za-z0-9-]{0,10}$'`),
    ...tenantPolicies('document_counters', { read: isMember, insert: can('settings.manage'), update: can('settings.manage') })
  ]
);
