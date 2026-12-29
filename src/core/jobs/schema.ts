import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../db/columns';
import { appUser, can, isMember, isSystem } from '../db/rls';
import { organisations } from '../organisations/schema';

export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    /** Null for work that belongs to no organisation, such as clean-up. */
    orgId: uuid('org_id').references(() => organisations.id),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status', { enum: ['queued', 'running', 'done', 'dead'] })
      .notNull()
      .default('queued'),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(8),
    /** New for every attempt. A worker whose lease ran out cannot overwrite the result of the next one. */
    claimToken: uuid('claim_token'),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastError: text('last_error'),
    /** Enqueuing the same key twice creates one job. */
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true })
  },
  (t) => [
    index('jobs_ready_idx')
      .on(t.runAt)
      .where(sql`status in ('queued', 'running')`),
    index('jobs_org_idx').on(t.orgId, t.createdAt.desc()),
    pgPolicy('jobs_read', {
      for: 'select',
      to: appUser,
      using: sql`${isSystem} or (org_id = (select app.org_id()) and ${can('jobs.manage')})`
    }),
    pgPolicy('jobs_insert', {
      for: 'insert',
      to: appUser,
      withCheck: sql`${isSystem} or (org_id = (select app.org_id()) and ${isMember})`
    }),
    pgPolicy('jobs_update', {
      for: 'update',
      to: appUser,
      using: sql`${isSystem} or (org_id = (select app.org_id()) and ${can('jobs.manage')})`,
      withCheck: sql`${isSystem} or (org_id = (select app.org_id()) and ${can('jobs.manage')})`
    }),
    pgPolicy('jobs_delete', { for: 'delete', to: appUser, using: isSystem })
  ]
);
