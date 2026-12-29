import { sql } from 'drizzle-orm';
import { pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from '../auth/schema';
import { createdAt, id, orgId } from '../db/columns';
import { isMember, isSelf, tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

/** A named set of filters, sorting and columns for one list. Personal to the user who saved it. */
export const savedViews = pgTable(
  'saved_views',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    list: text('list').notNull(),
    name: text('name').notNull(),
    /** The list's URL query string, without the page number. */
    query: text('query').notNull(),
    createdAt: createdAt()
  },
  (t) => [
    unique('saved_views_name_key').on(t.orgId, t.userId, t.list, t.name),
    ...tenantPolicies('saved_views', {
      read: sql`${isMember} and ${isSelf}`,
      insert: sql`${isMember} and ${isSelf}`,
      update: sql`${isMember} and ${isSelf}`,
      delete: sql`${isMember} and ${isSelf}`
    })
  ]
);
