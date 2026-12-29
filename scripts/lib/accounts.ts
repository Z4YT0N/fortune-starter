import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { sql } from 'drizzle-orm';
import { withContext, type Tx } from '@/core/db/client';
import { accounts, users } from '@/core/auth/schema';
import { createOrganisation } from '@/core/organisations/setup';
import { normalizeEmail } from '@/lib/text';

type Person = { name: string; email: string; password: string };

async function insertUser(tx: Tx, userId: string, person: Person) {
  await tx.insert(users).values({ id: userId, name: person.name, email: normalizeEmail(person.email), emailVerified: true });
  await tx.insert(accounts).values({ userId, accountId: userId, providerId: 'credential', password: await hashPassword(person.password) });
}

/** The first account of an installation, and the organisation it owns. */
export async function createOwner(person: Person, org: { name: string; nameEn?: string }) {
  const userId = randomUUID();
  const orgId = await withContext({ userId }, async (tx) => {
    await insertUser(tx, userId, person);
    return createOrganisation(tx, org);
  });
  return { userId, orgId };
}

/** Another person, already verified, joined through an invitation like everybody else. */
export async function createMember(person: Person, orgId: string, roleId: string, invitedBy: string) {
  const userId = randomUUID();
  const hash = randomUUID();
  await withContext({ userId: invitedBy, orgId }, async (tx) => {
    await tx.execute(sql`insert into invitations (org_id, email, name, role_id, token_hash, invited_by, expires_at)
      values (${orgId}, ${normalizeEmail(person.email)}, ${person.name}, ${roleId}, ${hash}, ${invitedBy}, now() + interval '1 hour')`);
  });
  await withContext({ userId }, async (tx) => {
    await insertUser(tx, userId, person);
    await tx.execute(sql`select app.accept_invitation(${hash})`);
  });
  return userId;
}
