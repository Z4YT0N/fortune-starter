import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, inject } from 'vitest';
import { withContext, type Tx } from '@/core/db/client';
import { sql } from 'drizzle-orm';

let owner: pg.Pool | undefined;

/** Direct access as the database owner, for arranging data. The code under test never uses it. */
export function ownerQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []) {
  owner ??= new pg.Pool({ connectionString: inject('ownerUrl'), max: 2 });
  return owner.query<T>(text, values);
}
export const closeOwner = async () => {
  await owner?.end();
  owner = undefined;
};

export type TestUser = { userId: string; orgId: string; email: string };
export const as = <T>(who: { userId: string; orgId: string }, work: (tx: Tx) => Promise<T>) => withContext(who, work);

export async function newUser(name = 'Test User') {
  const userId = randomUUID();
  const email = `${userId}@example.test`;
  await ownerQuery('insert into users (id, name, email, email_verified) values ($1, $2, $3, true)', [userId, name, email]);
  return { userId, email };
}

/** An organisation that can issue tax invoices, with its owner. */
export async function newOrg(name = 'شركة الاختبار') {
  const user = await newUser('المالك');
  const orgId = await withContext({ userId: user.userId }, async (tx) => {
    const { rows } = await tx.execute<{ id: string }>(sql`select app.create_organisation(${name}, 'Test Co') as id`);
    return rows[0].id;
  });
  await ownerQuery(
    `update organisations set vat_number = '310122393500003', cr_number = '1010000000', building_no = '1234',
       street = 'شارع العليا', district = 'العليا', city = 'الرياض', postal_code = '12211' where id = $1`,
    [orgId]
  );
  return { ...user, orgId };
}

export async function newRole(orgId: string, permissions: string[]) {
  const id = randomUUID();
  await ownerQuery('insert into roles (id, org_id, name) values ($1, $2, $3)', [id, orgId, `role ${id}`]);
  for (const permission of permissions) {
    await ownerQuery('insert into role_permissions (org_id, role_id, permission) values ($1, $2, $3)', [orgId, id, permission]);
  }
  return id;
}

export async function newMember(orgId: string, permissions: string[]): Promise<TestUser & { roleId: string }> {
  const user = await newUser();
  const roleId = await newRole(orgId, permissions);
  await ownerQuery('insert into members (org_id, user_id, role_id) values ($1, $2, $3)', [orgId, user.userId, roleId]);
  return { ...user, orgId, roleId };
}

/** The error code raised by a trigger, or Postgres's own code. Drizzle wraps the original error. */
export async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    let current = error as { cause?: unknown; code?: string; message: string };
    while (current.cause) current = current.cause as typeof current;
    return current.code === 'P0001' ? current.message : (current.code ?? current.message);
  }
  return 'no error';
}
export const expectCode = async (promise: Promise<unknown>, code: string) => expect(await codeOf(promise)).toBe(code);

/** Postgres: "new row violates row-level security policy" or "permission denied". */
export const DENIED = '42501';
