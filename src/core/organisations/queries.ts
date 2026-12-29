import 'server-only';
import { and, asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { users } from '../auth/schema';
import type { Context } from '../context/context';
import { withOrg } from '../context/context';
import type { Tx } from '../db/client';
import { invitations, members, organisations, rolePermissions, roles } from './schema';

export const listMembers = (ctx: Context) =>
  withOrg(ctx, (tx) =>
    tx
      .select({
        id: members.id,
        userId: members.userId,
        name: users.name,
        email: users.email,
        twoFactorEnabled: users.twoFactorEnabled,
        roleId: members.roleId,
        roleName: roles.name,
        roleNameEn: roles.nameEn,
        isOwner: roles.isOwner,
        status: members.status,
        createdAt: members.createdAt
      })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .innerJoin(roles, eq(roles.id, members.roleId))
      .where(eq(members.orgId, ctx.org.id))
      .orderBy(asc(members.status), asc(members.createdAt))
  );

export const listPendingInvitations = (ctx: Context) =>
  withOrg(ctx, (tx) =>
    tx
      .select({
        id: invitations.id,
        email: invitations.email,
        name: invitations.name,
        roleName: roles.name,
        roleNameEn: roles.nameEn,
        expiresAt: invitations.expiresAt,
        expired: sql<boolean>`${invitations.expiresAt} <= now()`
      })
      .from(invitations)
      .innerJoin(roles, eq(roles.id, invitations.roleId))
      .where(and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .orderBy(desc(invitations.createdAt))
  );

export const rolesWithPermissions = async (tx: Tx) => {
  const [rows, granted] = await Promise.all([
    tx
      .select({ id: roles.id, name: roles.name, nameEn: roles.nameEn, isOwner: roles.isOwner, members: count(members.id) })
      .from(roles)
      .leftJoin(members, eq(members.roleId, roles.id))
      .groupBy(roles.id)
      .orderBy(asc(roles.createdAt), asc(roles.id)),
    tx.select().from(rolePermissions)
  ]);
  const byRole = Map.groupBy(granted, (row) => row.roleId);
  // The owner first, then from the widest role to the narrowest.
  return rows
    .map((role) => ({ ...role, permissions: (byRole.get(role.id) ?? []).map((row) => row.permission) }))
    .toSorted((a, b) => Number(b.isOwner) - Number(a.isOwner) || b.permissions.length - a.permissions.length);
};
export type RoleWithPermissions = Awaited<ReturnType<typeof rolesWithPermissions>>[number];

export const listRoles = (ctx: Context) => withOrg(ctx, rolesWithPermissions);

/** For the organisation switch. */
export const listMyOrganisations = (ctx: Context) =>
  withOrg(ctx, (tx) =>
    tx.select({ id: organisations.id, name: organisations.name, nameEn: organisations.nameEn }).from(organisations).orderBy(asc(organisations.createdAt))
  );
