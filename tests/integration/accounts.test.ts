import { hashPassword } from 'better-auth/crypto';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '@/core/db/client';
import { newInvitationToken, previewInvitation } from '@/core/organisations/invitations';
import { members, organisations, rolePermissions, roles } from '@/core/organisations/schema';
import { limitRate } from '@/core/rate-limit';
import { as, codeOf, DENIED, expectCode, newMember, newOrg, newRole, newUser, ownerQuery } from './helpers';

type Org = Awaited<ReturnType<typeof newOrg>>;
let org: Org;
beforeAll(async () => {
  org = await newOrg();
});

const ownerRole = async (orgId: string) => (await ownerQuery<{ id: string }>('select id from roles where org_id = $1 and is_owner', [orgId])).rows[0].id;
const memberOf = async (userId: string) =>
  (await ownerQuery<{ id: string; status: string; role_id: string }>('select id, status, role_id from members where user_id = $1', [userId])).rows[0];

async function invite(email: string, roleId: string, by: { userId: string; orgId: string } = org) {
  const { token, tokenHash, expiresAt } = newInvitationToken();
  await as(by, (tx) =>
    tx.execute(sql`insert into invitations (org_id, email, name, role_id, token_hash, invited_by, expires_at)
      values (${by.orgId}, ${email}, 'ضيف', ${roleId}, ${tokenHash}, ${by.userId}, ${expiresAt.toISOString()})`)
  );
  return { token, tokenHash };
}
const accept = (userId: string, tokenHash: string) => withContext({ userId }, (tx) => tx.execute(sql`select app.accept_invitation(${tokenHash})`));

describe('invitations', () => {
  it('make the invited person a member once, even when the link is opened twice at the same moment', async () => {
    const guest = await newUser();
    const roleId = await newRole(org.orgId, ['customers.read']);
    const { token, tokenHash } = await invite(guest.email, roleId);
    expect(await previewInvitation(token)).toMatchObject({ email: guest.email, has_account: true });
    const results = await Promise.all([codeOf(accept(guest.userId, tokenHash)), codeOf(accept(guest.userId, tokenHash))]);
    expect(results.toSorted()).toEqual(['invitation_invalid', 'no error']);
    expect(await memberOf(guest.userId)).toMatchObject({ status: 'active', role_id: roleId });
    expect(await previewInvitation(token)).toBeNull();
  });

  it('are for one address: another account or an unverified one is refused', async () => {
    const [guest, stranger] = [await newUser(), await newUser()];
    const { tokenHash } = await invite(guest.email, await newRole(org.orgId, []));
    await expectCode(accept(stranger.userId, tokenHash), 'invitation_wrong_account');
    await ownerQuery('update users set email_verified = false where id = $1', [guest.userId]);
    await expectCode(accept(guest.userId, tokenHash), 'invitation_wrong_account');
  });

  it('stop working when they are old, withdrawn, or made by somebody who may no longer invite', async () => {
    const roleId = await newRole(org.orgId, ['customers.read']);
    const manager = await newMember(org.orgId, ['members.read', 'members.manage', 'customers.read']);
    const [late, withdrawn, orphan] = [await newUser(), await newUser(), await newUser()];
    const old = await invite(late.email, roleId);
    await ownerQuery(`update invitations set expires_at = now() - interval '1 minute' where token_hash = $1`, [old.tokenHash]);
    await expectCode(accept(late.userId, old.tokenHash), 'invitation_invalid');
    const gone = await invite(withdrawn.email, roleId);
    await ownerQuery('update invitations set revoked_at = now() where token_hash = $1', [gone.tokenHash]);
    await expectCode(accept(withdrawn.userId, gone.tokenHash), 'invitation_invalid');
    const left = await invite(orphan.email, roleId, manager);
    await ownerQuery(`update members set status = 'disabled' where user_id = $1`, [manager.userId]);
    await expectCode(accept(orphan.userId, left.tokenHash), 'invitation_invalid');
  });

  it('never bring back somebody who was disabled, and there is one open invitation for each address', async () => {
    const roleId = await newRole(org.orgId, ['customers.read']);
    const member = await newMember(org.orgId, ['customers.read']);
    const { tokenHash } = await invite(member.email, roleId);
    await ownerQuery(`update members set status = 'disabled' where user_id = $1`, [member.userId]);
    await expectCode(accept(member.userId, tokenHash), 'account_disabled');
    expect(await memberOf(member.userId)).toMatchObject({ status: 'disabled' });
    await expectCode(invite(member.email, roleId), '23505');
  });

  it('cannot be marked as accepted, moved to another address or opened again from the app', async () => {
    const roleId = await newRole(org.orgId, ['customers.read']);
    const { tokenHash } = await invite('one@example.test', roleId);
    const change = (statement: ReturnType<typeof sql>) => as(org, (tx) => tx.execute(sql`${statement} where token_hash = ${tokenHash}`));
    await expectCode(change(sql`update invitations set accepted_at = now()`), DENIED);
    await expectCode(change(sql`update invitations set email = 'two@example.test'`), DENIED);
    await expectCode(change(sql`update invitations set role_id = ${await ownerRole(org.orgId)}`), DENIED);
    const other = await newMember(org.orgId, ['members.manage']);
    await expectCode(change(sql`update invitations set invited_by = ${other.userId}`), 'invitation_invalid');
    await expectCode(change(sql`update invitations set revoked_at = now()`), 'no error');
    await expectCode(change(sql`update invitations set revoked_at = null`), 'invitation_invalid');
  });

  it('cannot offer a role above the inviter', async () => {
    const manager = await newMember(org.orgId, ['members.read', 'members.manage', 'customers.read']);
    await expectCode(invite('x@example.test', await ownerRole(org.orgId), manager), DENIED);
    await expectCode(invite('x@example.test', await newRole(org.orgId, ['settings.manage']), manager), DENIED);
    await expectCode(invite('x@example.test', await newRole(org.orgId, ['customers.read']), manager), 'no error');
  });
});

describe('roles', () => {
  it('cannot be used to climb: no granting what you lack, no editing a role above you, no owner role for yourself', async () => {
    const editor = await newMember(org.orgId, ['members.read', 'members.manage', 'roles.manage', 'customers.read']);
    const grant = (roleId: string, permission: string) => as(editor, (tx) => tx.insert(rolePermissions).values({ orgId: org.orgId, roleId, permission }));
    const low = await newRole(org.orgId, []);
    const high = await newRole(org.orgId, ['settings.manage']);
    await expectCode(grant(low, 'customers.read'), 'no error');
    await expectCode(grant(low, 'settings.manage'), DENIED);
    await expectCode(grant(editor.roleId, 'settings.manage'), DENIED);
    await expectCode(grant(high, 'customers.read'), DENIED);

    const own = await memberOf(editor.userId);
    const promote = async (roleId: string) => as(editor, (tx) => tx.update(members).set({ roleId }).where(eq(members.id, own.id)).returning());
    await expectCode(promote(await ownerRole(org.orgId)), DENIED);
    await expectCode(promote(high), DENIED);
    // Taking permissions away from somebody above is refused as well: the rows are out of reach.
    expect(await as(editor, (tx) => tx.delete(rolePermissions).where(eq(rolePermissions.roleId, high)).returning())).toEqual([]);
    expect(await as(editor, (tx) => tx.update(roles).set({ name: 'x' }).where(eq(roles.id, high)).returning())).toEqual([]);
  });

  it('keep a membership with its person', async () => {
    const [member, other] = [await newMember(org.orgId, []), await newUser()];
    await expectCode(
      as(org, (tx) => tx.update(members).set({ userId: other.userId }).where(eq(members.userId, member.userId))),
      DENIED
    );
  });

  it('cannot turn an ordinary role into the owner role', async () => {
    const id = await newRole(org.orgId, []);
    await expectCode(
      as(org, (tx) => tx.update(roles).set({ isOwner: true }).where(eq(roles.id, id))),
      'role_locked'
    );
  });
});

describe('the last owner', () => {
  it('stays, also when two owners remove each other at the same moment', async () => {
    const company = await newOrg('شركة مالكين');
    const role = await ownerRole(company.orgId);
    const second = await newUser();
    await ownerQuery('insert into members (org_id, user_id, role_id) values ($1, $2, $3)', [company.orgId, second.userId, role]);
    const disable = (by: string, target: string) =>
      as({ userId: by, orgId: company.orgId }, (tx) => tx.update(members).set({ status: 'disabled' }).where(eq(members.userId, target)).returning());
    // Whoever comes second is refused, or finds nothing to change because they are disabled by then.
    const results = await Promise.all([disable(company.userId, second.userId), disable(second.userId, company.userId)].map((work) => work.catch(() => [])));
    expect(results.flat()).toHaveLength(1);
    const { rows } = await ownerQuery(`select 1 from members where org_id = $1 and status = 'active'`, [company.orgId]);
    expect(rows).toHaveLength(1);
  });
});

describe('signing in', () => {
  it('needs an active membership or a waiting invitation', async () => {
    const may = async (userId: string) => (await ownerQuery<{ ok: boolean }>('select app.may_sign_in($1) as ok', [userId])).rows[0].ok;
    const member = await newMember(org.orgId, []);
    expect(await may(member.userId)).toBe(true);
    await ownerQuery(`update members set status = 'disabled' where user_id = $1`, [member.userId]);
    expect(await may(member.userId)).toBe(false);
    await invite(member.email, await newRole(org.orgId, []));
    expect(await may(member.userId)).toBe(true);
    expect(await may((await newUser()).userId)).toBe(false);
  });
});

describe('passwords', () => {
  const post = async (path: string, body: object, from: string, cookie = '') => {
    const { auth } = await import('@/core/auth/auth');
    const headers = { 'content-type': 'application/json', origin: 'http://localhost:3000', 'x-forwarded-for': from, cookie };
    return auth().handler(new Request(`http://localhost:3000/api/auth${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));
  };
  const withPassword = async (password: string) => {
    const user = await newMember(org.orgId, []);
    const hash = await hashPassword(password);
    await ownerQuery(`insert into accounts (user_id, account_id, provider_id, password) values ($1, $3, 'credential', $2)`, [user.userId, hash, user.userId]);
    return user;
  };

  it('a stranger who tries to guess one cannot keep the owner out', async () => {
    const { email } = await withPassword('right-password-1');
    const guess = async () => (await post('/sign-in/email', { email, password: 'wrong-password' }, '203.0.113.9')).status;
    for (let attempt = 0; attempt < 10; attempt++) expect(await guess()).toBe(401);
    expect(await guess()).toBe(429);
    for (let attempt = 0; attempt < 4; attempt++) await post('/request-password-reset', { email }, '203.0.113.9');
    expect((await post('/sign-in/email', { email, password: 'right-password-1' }, '198.51.100.7')).status).toBe(200);
    expect((await post('/request-password-reset', { email }, '198.51.100.7')).status).toBe(200);
  });

  it('a new one makes every older reset link useless', async () => {
    const { email, userId } = await withPassword('first-password-1');
    const links = async () =>
      (await ownerQuery<{ identifier: string }>(`select identifier from verifications where value = $1`, [userId])).rows.map(
        (row) => row.identifier.split(':')[1]
      );
    const from = '198.51.100.8';
    await post('/request-password-reset', { email }, from);
    const [older] = await links();
    await post('/request-password-reset', { email }, from);
    const newer = (await links()).find((token) => token !== older)!;
    expect((await post('/reset-password', { newPassword: 'second-password-2', token: newer }, from)).status).toBe(200);
    expect((await post('/reset-password', { newPassword: 'attacker-password', token: older }, from)).status).toBe(400);

    await post('/request-password-reset', { email }, from);
    const [waiting] = await links();
    const signedIn = await post('/sign-in/email', { email, password: 'second-password-2' }, from);
    const cookie = signedIn.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    expect((await post('/change-password', { currentPassword: 'second-password-2', newPassword: 'third-password-3' }, from, cookie)).status).toBe(200);
    expect((await post('/reset-password', { newPassword: 'attacker-password', token: waiting }, from)).status).toBe(400);
  });
});

describe('an organisation', () => {
  it('is changed only by those who manage settings, and never created or deleted from the app directly', async () => {
    const member = await newMember(org.orgId, ['customers.read']);
    expect(await as(member, (tx) => tx.update(organisations).set({ name: 'x' }).returning())).toEqual([]);
    await expectCode(
      as(org, (tx) => tx.insert(organisations).values({ name: 'x' })),
      DENIED
    );
    await expectCode(
      as(org, (tx) => tx.delete(organisations).where(eq(organisations.id, org.orgId))),
      DENIED
    );
  });
});

describe('rate limits', () => {
  it('count attempts from several requests at once, per key', async () => {
    const key = `test:${org.orgId}`;
    const results = await Promise.all(Array.from({ length: 8 }, () => codeOf(limitRate(key, 5, 60))));
    expect(results.filter((code) => code === 'no error')).toHaveLength(5);
    await expectCode(limitRate(`${key}:other`, 5, 60), 'no error');
  });

  it('start again after the window', async () => {
    const key = `window:${org.orgId}`;
    await limitRate(key, 1, 60);
    await expectCode(limitRate(key, 1, 60), 'rate_limited');
    await ownerQuery(`update rate_counters set started_at = now() - interval '61 seconds' where key = $1`, [key]);
    await expectCode(limitRate(key, 1, 60), 'no error');
  });
});
