'use server';

import { hashPassword } from 'better-auth/crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { isMultiOrg } from '@/config/app';
import { env } from '@/config/env';
import { defaultLocale } from '@/i18n/locale';
import { localName } from '@/lib/text';
import { email, id, optionalText, password, text, z } from '@/lib/validation';
import { changesBetween } from '../audit/audit';
import { auth } from '../auth/auth';
import { sendAuthEmail } from '../auth/emails';
import { accounts, sessions, users } from '../auth/schema';
import { clientIp, getSession, type Context } from '../context/context';
import { defineAction, definePublicAction } from '../context/define-action';
import { withContext, type Tx } from '../db/client';
import { AppError } from '../errors';
import { permissionKeys, withRequirements } from '../permissions/catalogue';
import { networkOf } from '../client-ip';
import { limitRate } from '../rate-limit';
import { organisationInput } from './input';
import { hashInvitationToken, newInvitationToken, previewInvitation } from './invitations';
import { invitations, members, organisations, rolePermissions, roles } from './schema';
import { createOrganisation as create } from './setup';

const byId = z.object({ id: id() });
const INVITATIONS = { name: 'invite', max: 50, seconds: 3600 };

async function roleById(tx: Tx, roleId: string) {
  const [role] = await tx.select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw new AppError('not_found');
  const { rows } = await tx.execute<{ ok: boolean }>(sql`select app.covers_role(${roleId}) as ok`);
  // The database refuses this too. Asking first gives a message that explains it.
  if (!rows[0].ok) throw new AppError('role_above_yours');
  return role;
}

const sendInvitation = (ctx: Context, to: { email: string; name: string }, token: string) => () =>
  sendAuthEmail('invite', to, {
    url: `${env().APP_URL}/invite/${token}`,
    locale: defaultLocale,
    org: localName(ctx.org, defaultLocale)
  });

export const inviteMember = defineAction(
  { permission: 'members.manage', limit: INVITATIONS, input: z.object({ name: text(100), email: email(), roleId: id() }) },
  async ({ ctx, tx, input, audit, afterCommit }) => {
    const role = await roleById(tx, input.roleId);
    const [existing] = await tx
      .select({ status: members.status })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.orgId, ctx.org.id), eq(users.email, input.email)));
    if (existing) throw new AppError(existing.status === 'active' ? 'already_member' : 'member_disabled');

    // A new invitation replaces older ones for the same address.
    await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(invitations.email, input.email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)));
    const { token, ...secret } = newInvitationToken();
    await tx.insert(invitations).values({ ...input, ...secret, orgId: ctx.org.id, invitedBy: ctx.user.id });
    await audit({ action: 'member.invited', entity: { type: 'member', label: input.email }, changes: { role: { to: role.name } } });
    afterCommit(sendInvitation(ctx, input, token));
  }
);

export const resendInvitation = defineAction(
  { permission: 'members.manage', limit: INVITATIONS, input: byId },
  async ({ ctx, tx, input, audit, afterCommit }) => {
    // A fresh token: the old link stops working, and this person now answers for the invitation.
    const { token, ...secret } = newInvitationToken();
    const [invitation] = await tx
      .update(invitations)
      .set({ ...secret, invitedBy: ctx.user.id })
      .where(and(eq(invitations.id, input.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning();
    if (!invitation) throw new AppError('not_found');
    await audit({ action: 'member.invitation_resent', entity: { type: 'member', label: invitation.email } });
    afterCommit(sendInvitation(ctx, invitation, token));
  }
);

export const revokeInvitation = defineAction({ permission: 'members.manage', input: byId }, async ({ tx, input, audit }) => {
  const [invitation] = await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(and(eq(invitations.id, input.id), isNull(invitations.acceptedAt)))
    .returning();
  if (!invitation) throw new AppError('not_found');
  await audit({ action: 'member.invitation_revoked', entity: { type: 'member', label: invitation.email } });
});

async function otherMember(tx: Tx, ctx: Context, memberId: string) {
  const [member] = await tx
    .select({ id: members.id, userId: members.userId, roleId: members.roleId, status: members.status, name: users.name, email: users.email })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.id, memberId), eq(members.orgId, ctx.org.id)))
    .for('no key update', { of: members });
  if (!member) throw new AppError('not_found');
  if (member.userId === ctx.user.id) throw new AppError('own_membership');
  await roleById(tx, member.roleId);
  return member;
}

/** Row-level security leaves out rows that are out of reach, without an error. Nothing changed means refused. */
async function changeMember(tx: Tx, id: string, values: { roleId?: string; status?: 'active' | 'disabled' }) {
  const changed = await tx.update(members).set(values).where(eq(members.id, id)).returning({ id: members.id });
  if (!changed.length) throw new AppError('role_above_yours');
}

export const changeMemberRole = defineAction(
  { permission: 'members.manage', input: z.object({ id: id(), roleId: id() }) },
  async ({ ctx, tx, input, audit }) => {
    const member = await otherMember(tx, ctx, input.id);
    const role = await roleById(tx, input.roleId);
    const [before] = await tx.select({ name: roles.name }).from(roles).where(eq(roles.id, member.roleId));
    await changeMember(tx, member.id, { roleId: role.id });
    await audit({
      action: 'member.role_changed',
      entity: { type: 'member', id: member.id, label: member.name },
      changes: { role: { from: before?.name, to: role.name } }
    });
  }
);

export const setMemberStatus = defineAction(
  { permission: 'members.manage', input: z.object({ id: id(), status: z.enum(['active', 'disabled']) }) },
  async ({ ctx, tx, input, audit }) => {
    const member = await otherMember(tx, ctx, input.id);
    await changeMember(tx, member.id, { status: input.status });
    if (input.status === 'disabled') {
      await tx
        .update(invitations)
        .set({ revokedAt: new Date() })
        .where(and(eq(invitations.email, member.email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)));
      // Signed out at once, unless they also work for another organisation: that is not ours to end.
      const { rows } = await tx.execute<{ elsewhere: boolean }>(sql`select app.may_sign_in(${member.userId}) as elsewhere`);
      if (rows[0].elsewhere)
        await tx
          .update(sessions)
          .set({ activeOrgId: null })
          .where(and(eq(sessions.userId, member.userId), eq(sessions.activeOrgId, ctx.org.id)));
      else await tx.delete(sessions).where(eq(sessions.userId, member.userId));
    }
    await audit({ action: `member.${input.status === 'disabled' ? 'disabled' : 'enabled'}`, entity: { type: 'member', id: member.id, label: member.name } });
  }
);

export const saveRole = defineAction(
  {
    permission: 'roles.manage',
    input: z.object({ id: id().optional(), name: text(60), nameEn: optionalText(60), permissions: z.array(z.enum(permissionKeys as [string, ...string[]])) })
  },
  async ({ ctx, tx, input, audit }) => {
    const wanted = withRequirements(input.permissions);
    if (wanted.some((permission) => !ctx.can(permission))) throw new AppError('grant_too_much');

    let current: string[] = [];
    let roleId = input.id;
    if (roleId) {
      // Two people who edit the same role at once: the second waits, and everything below sees what the first saved.
      await tx.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId)).for('no key update');
      const role = await roleById(tx, roleId);
      if (role.isOwner) throw new AppError('role_locked');
      current = (await tx.select({ key: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId))).map((row) => row.key);
      const saved = await tx.update(roles).set({ name: input.name, nameEn: input.nameEn }).where(eq(roles.id, roleId)).returning({ id: roles.id });
      if (!saved.length) throw new AppError('role_above_yours');
    } else {
      [{ id: roleId }] = await tx.insert(roles).values({ orgId: ctx.org.id, name: input.name, nameEn: input.nameEn }).returning({ id: roles.id });
    }

    const added = wanted.filter((key) => !current.includes(key));
    const removed = current.filter((key) => !wanted.includes(key));
    if (removed.length) await tx.delete(rolePermissions).where(and(eq(rolePermissions.roleId, roleId), inArray(rolePermissions.permission, removed)));
    if (added.length) await tx.insert(rolePermissions).values(added.map((permission) => ({ orgId: ctx.org.id, roleId: roleId!, permission })));
    await audit({
      action: input.id ? 'role.updated' : 'role.created',
      entity: { type: 'role', id: roleId, label: input.name },
      changes: added.length || removed.length ? { permissions: { from: removed, to: added } } : undefined
    });
    return { id: roleId };
  }
);

export const deleteRole = defineAction({ permission: 'roles.manage', input: byId }, async ({ tx, input, audit }) => {
  const role = await roleById(tx, input.id);
  if (role.isOwner) throw new AppError('role_locked');
  const [used] = await tx.select({ id: members.id }).from(members).where(eq(members.roleId, role.id)).limit(1);
  if (used) throw new AppError('role_in_use');
  await tx.delete(roles).where(eq(roles.id, role.id));
  await audit({ action: 'role.deleted', entity: { type: 'role', id: role.id, label: role.name } });
});

export const saveOrganisation = defineAction({ permission: 'settings.manage', input: organisationInput }, async ({ ctx, tx, input, audit }) => {
  const [after] = await tx.update(organisations).set(input).where(eq(organisations.id, ctx.org.id)).returning();
  await audit({
    action: 'organisation.updated',
    entity: { type: 'organisation', id: ctx.org.id, label: after.name },
    changes: changesBetween(ctx.org, after)
  });
});

export const switchOrganisation = defineAction({ permission: null, input: byId }, async ({ ctx, tx, input }) => {
  if (!isMultiOrg() || !ctx.orgIds.includes(input.id)) throw new AppError('forbidden');
  await tx.update(sessions).set({ activeOrgId: input.id }).where(eq(sessions.id, ctx.sessionId));
});

/** Multi-organisation mode only: an owner opens another company. */
export const createOrganisation = defineAction(
  { permission: null, input: z.object({ name: text(120), nameEn: optionalText(120) }) },
  async ({ ctx, tx, input, audit }) => {
    if (!isMultiOrg() || !ctx.member.isOwner) throw new AppError('forbidden');
    const orgId = await create(tx, input);
    await tx.update(sessions).set({ activeOrgId: orgId }).where(eq(sessions.id, ctx.sessionId));
    await tx.execute(sql`select set_config('app.org_id', ${ctx.org.id}, true)`);
    await audit({ action: 'organisation.created', entity: { type: 'organisation', id: orgId, label: input.name } });
    return { id: orgId };
  }
);

export const acceptInvitation = definePublicAction(
  {
    because: 'the caller holds an unguessable, single-use invitation token',
    input: z.object({ token: z.string().min(20).max(100), name: text(100).optional(), password: password().optional() })
  },
  async (input) => {
    await limitRate(`accept:${networkOf(await clientIp())}`, 20, 600);
    const invitation = await previewInvitation(input.token);
    if (!invitation) throw new AppError('invitation_invalid');
    const accept = (tx: Tx) => tx.execute(sql`select app.accept_invitation(${hashInvitationToken(input.token)})`);

    if (invitation.has_account) {
      // An existing account must prove itself: holding the link is not enough to act for it.
      const session = await getSession();
      if (session?.user.email !== invitation.email) throw new AppError('invitation_sign_in');
      await withContext({ userId: session.user.id }, accept);
    } else {
      if (!input.name) throw new AppError('invalid_input', {}, { name: 'required' });
      if (!input.password) throw new AppError('invalid_input', {}, { password: 'required' });
      const userId = randomUUID();
      const hash = await hashPassword(input.password);
      await withContext({ userId }, async (tx) => {
        // The link was delivered to this address, which verifies it.
        await tx.insert(users).values({ id: userId, name: input.name!, email: invitation.email, emailVerified: true });
        await tx.insert(accounts).values({ userId, accountId: userId, providerId: 'credential', password: hash });
        await accept(tx);
      });
      await auth().api.signInEmail({ body: { email: invitation.email, password: input.password }, headers: await headers() });
    }
    redirect('/');
  }
);
