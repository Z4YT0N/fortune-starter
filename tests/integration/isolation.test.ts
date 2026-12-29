import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertRestrictedRole, rawDb, withContext } from '@/core/db/client';
import { files } from '@/core/files/schema';
import { as, DENIED, expectCode, newMember, newOrg, newRole, ownerQuery } from './helpers';

type Org = Awaited<ReturnType<typeof newOrg>>;
let a: Org;
let b: Org;
/** Files stand for any table of an organisation: their rules are the same ones every module uses. */
const file = (orgId: string, name = 'عقد') => ({
  orgId,
  name,
  scope: 'customers',
  entityId: randomUUID(),
  mimeType: 'application/pdf',
  size: 1,
  storageKey: randomUUID()
});

beforeAll(async () => {
  a = await newOrg('شركة أ');
  b = await newOrg('شركة ب');
  await as(a, (tx) => tx.insert(files).values(file(a.orgId, 'عقد أ')));
  await as(b, (tx) => tx.insert(files).values(file(b.orgId, 'عقد ب')));
});

describe('every table', () => {
  it('has row-level security and at least one policy', async () => {
    const { rows } = await ownerQuery<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and (not c.relrowsecurity or not exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
    expect(rows).toEqual([]);
  });

  it('that has org_id shows nothing without an identity, and nothing of another organisation', async () => {
    const { rows } = await ownerQuery<{ table_name: string }>(
      `select table_name from information_schema.columns where table_schema = 'public' and column_name = 'org_id'`
    );
    expect(rows.length).toBeGreaterThan(8);
    for (const { table_name } of rows) {
      const count = sql.raw(`select count(*)::int as n from "${table_name}"`);
      const anonymous = await rawDb().execute<{ n: number }>(count);
      expect([table_name, anonymous.rows[0].n]).toEqual([table_name, 0]);
      const foreign = await as(a, (tx) =>
        tx.execute<{ n: number }>(sql.raw(`select count(*)::int as n from "${table_name}" where org_id is distinct from '${a.orgId}'`))
      );
      expect([table_name, foreign.rows[0].n]).toEqual([table_name, 0]);
    }
  });

  it('is reached through one connection at a time: a transaction inside a transaction is an error at once', async () => {
    await expect(as(a, async () => as(a, async () => 'unreachable'))).rejects.toThrow('second database connection');
    // Two at the same time, not one inside the other, are fine.
    expect(await Promise.all([as(a, async () => 1), as(b, async () => 2)])).toEqual([1, 2]);
  });

  it('has a view only when the view obeys the reader', async () => {
    const { rows } = await ownerQuery(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('v', 'm') and not coalesce(c.reloptions::text like '%security_invoker=true%', false)`);
    expect(rows).toEqual([]);
  });
});

describe('database functions', () => {
  it('pin search_path, and none of the internal ones can be called by the app', async () => {
    const { rows } = await ownerQuery<{ proname: string; callable: boolean; safe: boolean; definer: boolean }>(`
      select p.proname, p.prosecdef as definer, has_function_privilege('app_user', p.oid, 'execute') as callable,
        coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false) as safe
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'`);
    expect(rows.filter((row) => !row.safe)).toEqual([]);
    // The complete list of privileged functions the app may call. Review a new one before adding it here.
    expect(
      rows
        .filter((row) => row.definer && row.callable)
        .map((row) => row.proname)
        .toSorted()
    ).toEqual([
      'accept_invitation',
      'can',
      'covers_role',
      'create_organisation',
      'invitation_preview',
      'is_member',
      'may_sign_in',
      'members_with',
      'my_org_ids'
    ]);
  });
});

describe('isolation between organisations', () => {
  it('reads only its own rows', async () => {
    const seen = await as(a, (tx) => tx.select({ name: files.name }).from(files));
    expect(seen).toEqual([{ name: 'عقد أ' }]);
  });

  it('cannot write into, move to, change or delete from another organisation', async () => {
    await expectCode(
      as(a, (tx) => tx.insert(files).values(file(b.orgId))),
      DENIED
    );
    await expectCode(
      as(a, (tx) => tx.update(files).set({ orgId: b.orgId })),
      DENIED
    );
    const changed = await as(a, (tx) =>
      tx
        .update(files)
        .set({ name: 'x' })
        .where(sql`org_id = ${b.orgId}`)
        .returning()
    );
    expect(changed).toEqual([]);
  });

  it('gives nothing to somebody who names an organisation they are not in', async () => {
    const intruder = { userId: a.userId, orgId: b.orgId };
    expect(await as(intruder, (tx) => tx.select().from(files))).toEqual([]);
    await expectCode(
      as(intruder, (tx) => tx.insert(files).values(file(b.orgId))),
      DENIED
    );
  });

  it('gives nothing to a disabled member', async () => {
    const member = await newMember(a.orgId, ['customers.read', 'customers.write']);
    expect(await as(member, (tx) => tx.select().from(files))).toHaveLength(1);
    await ownerQuery(`update members set status = 'disabled' where user_id = $1`, [member.userId]);
    expect(await as(member, (tx) => tx.select().from(files))).toEqual([]);
  });

  it('cannot point a row at a parent in another organisation', async () => {
    const foreignRole = await newRole(b.orgId, []);
    await expectCode(ownerQuery('insert into members (org_id, user_id, role_id) values ($1, $2, $3)', [a.orgId, b.userId, foreignRole]), '23503');
  });
});

describe('request identity', () => {
  it('does not stay on a pooled connection after commit, rollback or error', async () => {
    const identity = () =>
      rawDb().execute(sql`select coalesce(current_setting('app.user_id', true), '') || coalesce(current_setting('app.system', true), '') as id`);
    for (let round = 0; round < 5; round++) {
      await withContext({ ...a, system: true }, (tx) => tx.select().from(files));
      await withContext(a, () => Promise.reject(new Error('stop'))).catch(() => {});
      await withContext(a, (tx) => tx.execute(sql`select 1 / 0`)).catch(() => {});
      const all = await Promise.all(Array.from({ length: 10 }, identity));
      expect(all.every(({ rows }) => rows[0].id === '')).toBe(true);
    }
  });

  it('starts only with a role that row-level security applies to', async () => {
    await expect(assertRestrictedRole()).resolves.toBeUndefined();
  });
});
