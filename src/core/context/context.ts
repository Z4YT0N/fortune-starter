import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';
import type { Locale } from '@/config/app';
import { env } from '@/config/env';
import { auth } from '../auth/auth';
import { withContext, type Tx } from '../db/client';
import { members, organisations, rolePermissions, roles } from '../organisations/schema';
import { permissionKeys } from '../permissions/catalogue';

export type Organisation = typeof organisations.$inferSelect;

/** Who is asking, for which organisation, and what they may do. Resolved on the server, once per request. */
export type Context = {
  user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
  sessionId: string;
  org: Organisation;
  member: { id: string; roleId: string; roleName: string; roleNameEn: string | null; isOwner: boolean };
  /** Every organisation the person belongs to. One entry in single-company mode. */
  orgIds: string[];
  permissions: string[];
  can: (permission: string) => boolean;
  locale: Locale;
  ipAddress: string | null;
};

export const getSession = cache(async () => auth().api.getSession({ headers: await headers() }));

/** Null when nobody is signed in, or when the person has no active membership any more. */
export const getContext = cache(async (): Promise<Context | null> => {
  const session = await getSession();
  if (!session) return null;
  const [locale, ipAddress] = await Promise.all([getLocale(), clientIp()]);

  return withContext({ userId: session.user.id }, async (tx) => {
    const memberships = await tx
      .select({ id: members.id, orgId: members.orgId, roleId: members.roleId })
      .from(members)
      .where(and(eq(members.userId, session.user.id), eq(members.status, 'active')))
      .orderBy(asc(members.createdAt));
    const member = memberships.find((row) => row.orgId === session.session.activeOrgId) ?? memberships[0];
    if (!member) return null;

    await tx.execute(sql`select set_config('app.org_id', ${member.orgId}, true)`);
    const [org] = await tx.select().from(organisations).where(eq(organisations.id, member.orgId));
    const [role] = await tx.select().from(roles).where(eq(roles.id, member.roleId));
    if (!org || !role) return null;
    const granted = role.isOwner
      ? permissionKeys
      : (await tx.select({ key: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.roleId, role.id))).map((row) => row.key);
    const held = new Set(granted);

    return {
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        twoFactorEnabled: Boolean(session.user.twoFactorEnabled)
      },
      sessionId: session.session.id,
      org,
      member: { id: member.id, roleId: role.id, roleName: role.name, roleNameEn: role.nameEn, isOwner: role.isOwner },
      orgIds: memberships.map((row) => row.orgId),
      permissions: [...held],
      can: (permission) => held.has(permission),
      locale: locale as Locale,
      ipAddress
    };
  });
});

/** Runs database work as the signed-in person in their organisation. */
export const withOrg = <T>(ctx: Context, work: (tx: Tx) => Promise<T>) => withContext({ userId: ctx.user.id, orgId: ctx.org.id }, work);

export const actorOf = (ctx: Context) => ({
  orgId: ctx.org.id,
  userId: ctx.user.id,
  userName: ctx.user.name,
  userEmail: ctx.user.email,
  ipAddress: ctx.ipAddress
});

/** The address our own proxy reported. With several hops, the last one is the one it saw itself. */
export async function clientIp() {
  const value = (await headers()).get(env().CLIENT_IP_HEADER);
  return value?.split(',').at(-1)?.trim() || null;
}
