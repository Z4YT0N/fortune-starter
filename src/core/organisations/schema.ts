import { sql } from 'drizzle-orm';
import { boolean, char, check, foreignKey, index, pgPolicy, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from '../auth/schema';
import { createdAt, id, orgId, updatedAt } from '../db/columns';
import { appUser, can, isMember, isSelf, isSystem, orgMatches, tenantPolicies } from '../db/rls';

export const organisations = pgTable(
  'organisations',
  {
    id: id(),
    /** Primary (Arabic) name. Every `name` in the kit has an optional `name_en` beside it. */
    name: text('name').notNull(),
    nameEn: text('name_en'),
    vatNumber: text('vat_number'),
    crNumber: text('cr_number'),
    buildingNo: text('building_no'),
    street: text('street'),
    district: text('district'),
    city: text('city'),
    postalCode: text('postal_code'),
    country: char('country', { length: 2 }).notNull().default('SA'),
    phone: text('phone'),
    email: text('email'),
    website: text('website'),
    logoFileId: uuid('logo_file_id'),
    /** Currency of the books and of VAT totals. */
    baseCurrency: char('base_currency', { length: 3 }).notNull().default('SAR'),
    timezone: text('timezone').notNull().default('Asia/Riyadh'),
    defaultLocale: text('default_locale').notNull().default('ar'),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  () => [
    pgPolicy('organisations_read', {
      for: 'select',
      to: appUser,
      using: sql`${isSystem} or id in (select app.my_org_ids())`
    }),
    pgPolicy('organisations_update', {
      for: 'update',
      to: appUser,
      using: sql`id = (select app.org_id()) and ${can('settings.manage')}`,
      withCheck: sql`id = (select app.org_id()) and ${can('settings.manage')}`
    })
  ]
);

export const roles = pgTable(
  'roles',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    name: text('name').notNull(),
    nameEn: text('name_en'),
    /** Holds every permission, present and future. One per organisation, cannot be edited. */
    isOwner: boolean('is_owner').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [
    unique('roles_org_id_key').on(t.orgId, t.id),
    unique('roles_org_name_key').on(t.orgId, t.name),
    ...tenantPolicies('roles', {
      read: isMember,
      insert: sql`${can('roles.manage')} and not is_owner`,
      update: sql`${can('roles.manage')} and not is_owner and app.covers_role(id)`,
      delete: sql`${can('roles.manage')} and not is_owner and app.covers_role(id)`
    })
  ]
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    orgId: orgId(),
    roleId: uuid('role_id').notNull(),
    permission: text('permission').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.roleId, t.permission] }),
    foreignKey({ columns: [t.orgId, t.roleId], foreignColumns: [roles.orgId, roles.id] }).onDelete('cascade'),
    // Nobody can hand out a permission they do not hold.
    ...tenantPolicies('role_permissions', {
      read: isMember,
      insert: sql`${can('roles.manage')} and app.can(permission) and app.covers_role(role_id)`,
      delete: sql`${can('roles.manage')} and app.can(permission) and app.covers_role(role_id)`
    })
  ]
);

export const members = pgTable(
  'members',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    roleId: uuid('role_id').notNull(),
    status: text('status', { enum: ['active', 'disabled'] })
      .notNull()
      .default('active'),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [
    unique('members_org_user_key').on(t.orgId, t.userId),
    index('members_user_idx').on(t.userId),
    foreignKey({ columns: [t.orgId, t.roleId], foreignColumns: [roles.orgId, roles.id] }),
    check('members_status_check', sql`status in ('active', 'disabled')`),
    // Members are added only by app.accept_invitation() and app.create_organisation().
    pgPolicy('members_read', {
      for: 'select',
      to: appUser,
      using: sql`${isSelf} or (${orgMatches} and ${can('members.read')})`
    }),
    pgPolicy('members_update', {
      for: 'update',
      to: appUser,
      using: sql`${orgMatches} and ${can('members.manage')} and app.covers_role(role_id)`,
      withCheck: sql`${orgMatches} and ${can('members.manage')} and app.covers_role(role_id)`
    })
  ]
);

export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    email: text('email').notNull(),
    name: text('name').notNull(),
    roleId: uuid('role_id').notNull(),
    /** SHA-256 of the token in the link. The token itself is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    /** Null when created from the command line. */
    invitedBy: uuid('invited_by').references(() => users.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt()
  },
  (t) => [
    index('invitations_org_idx').on(t.orgId, t.createdAt),
    // One open invitation for each address: withdrawing it withdraws all there is.
    uniqueIndex('invitations_one_open')
      .on(t.orgId, t.email)
      .where(sql`accepted_at is null and revoked_at is null`),
    foreignKey({ columns: [t.orgId, t.roleId], foreignColumns: [roles.orgId, roles.id] }).onDelete('cascade'),
    ...tenantPolicies('invitations', {
      read: can('members.manage'),
      insert: sql`${can('members.manage')} and app.covers_role(role_id) and invited_by = (select app.user_id()) and accepted_at is null`,
      update: sql`${can('members.manage')} and app.covers_role(role_id)`
    })
  ]
);
