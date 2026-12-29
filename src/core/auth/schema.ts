import { bigint, boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { appOnlyPolicy } from '../db/rls';
import { createdAt, id, updatedAt } from '../db/columns';

// Tables owned by Better Auth. Field names follow its schema; do not rename the properties.

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
    /** Interface language; null follows the organisation. */
    locale: text('locale'),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  () => [appOnlyPolicy('users')]
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    token: text('token').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    /** Chosen organisation in multi-organisation mode. Membership is checked again on every request. */
    activeOrgId: uuid('active_org_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [index('sessions_user_idx').on(t.userId), appOnlyPolicy('sessions')]
);

export const accounts = pgTable(
  'accounts',
  {
    id: id(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [index('accounts_user_idx').on(t.userId), appOnlyPolicy('accounts')]
);

export const verifications = pgTable(
  'verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier), appOnlyPolicy('verifications')]
);

export const twoFactors = pgTable(
  'two_factors',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    secret: text('secret').notNull(),
    backupCodes: text('backup_codes').notNull(),
    verified: boolean('verified').default(true),
    failedVerificationCount: integer('failed_verification_count').default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true })
  },
  (t) => [index('two_factors_user_idx').on(t.userId), appOnlyPolicy('two_factors')]
);

/** Better Auth's own counters. It deletes every row older than its longest window, so ours are elsewhere. */
export const rateLimits = pgTable(
  'rate_limits',
  {
    id: id(),
    key: text('key').notNull().unique(),
    count: integer('count').notNull(),
    lastRequest: bigint('last_request', { mode: 'number' }).notNull()
  },
  () => [appOnlyPolicy('rate_limits')]
);

/** Counters of `limitRate()`. */
export const rateCounters = pgTable(
  'rate_counters',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow()
  },
  () => [appOnlyPolicy('rate_counters')]
);
