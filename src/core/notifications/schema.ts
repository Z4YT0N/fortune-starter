import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from '../auth/schema';
import { createdAt, id, orgId } from '../db/columns';
import { isMember, isSelf, isSystem, tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Message key under `notifications.*`. The text is rendered in the reader's language. */
    type: text('type').notNull(),
    params: jsonb('params').$type<Record<string, string | number>>().notNull().default({}),
    /** Path inside the app. Never an external address. */
    href: text('href'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt()
  },
  (t) => [
    index('notifications_user_idx').on(t.orgId, t.userId, t.createdAt.desc()),
    check('notifications_internal_href', sql`href is null or href ~ '^/([^/\\\\]|$)'`),
    ...tenantPolicies('notifications', {
      read: sql`${isMember} and (${isSelf} or ${isSystem})`,
      insert: isMember,
      update: sql`${isMember} and ${isSelf}`,
      delete: isSystem
    })
  ]
);
