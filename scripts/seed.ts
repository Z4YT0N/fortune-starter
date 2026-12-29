/**
 * `pnpm db:seed`: a fictional company with a year of business, for development and demonstrations.
 * Refuses to run in production or in a database that already has an organisation.
 *
 * The company and its people are made here. Each module adds its own data in `src/modules/<module>/seed.ts`.
 */
import { existsSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { closeDb, withContext } from '@/core/db/client';
import { documentSettings } from '@/core/documents/settings';
import { rolesWithPermissions } from '@/core/organisations/queries';
import { organisations } from '@/core/organisations/schema';
import { writeSettings } from '@/core/settings/settings';
import { todayIn } from '@/lib/dates';
import { modules } from '@/modules';
import type { Demo } from '@/modules/types';
import { loadEnv } from './dev-env';
import { createMember, createOwner } from './lib/accounts';

loadEnv();
if (process.env.NODE_ENV === 'production') throw new Error('Demo data does not belong in production.');
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) throw new Error('Set SEED_PASSWORD (10 characters or more) in .env.');

const people = [
  { name: 'سارة العتيبي', email: 'owner@ofoq.example', role: 'Owner' },
  { name: 'خالد الدوسري', email: 'manager@ofoq.example', role: 'Manager' },
  { name: 'نورة القحطاني', email: 'accountant@ofoq.example', role: 'Accountant' },
  { name: 'فهد الشمري', email: 'sales@ofoq.example', role: 'Sales' },
  { name: 'ريم الحربي', email: 'viewer@ofoq.example', role: 'Read only' },
  { name: 'ماجد الغامدي', email: 'former@ofoq.example', role: 'Sales' }
];

const owner = new pg.Client({ connectionString: process.env.DATABASE_MIGRATION_URL });
await owner.connect();
if ((await owner.query('select 1 from organisations limit 1')).rowCount) {
  console.error('This database already has an organisation. To start again, stop `pnpm dev` and delete the folder .data.');
  process.exit(1);
}

const [first, ...team] = people;
const me = await createOwner({ ...first, password }, { name: 'شركة أفق الشمال للتجهيزات', nameEn: 'Ofoq Al Shamal Supplies Co.' });
const org = await withContext(me, async (tx) => {
  await writeSettings(tx, me.orgId, documentSettings, {
    language: 'ar',
    bankName: 'بنك المثال',
    accountName: 'شركة أفق الشمال للتجهيزات',
    iban: 'SA00 0000 0000 0000 0000 0000',
    footer: 'شكرًا لتعاملكم معنا'
  });
  const [saved] = await tx
    .update(organisations)
    .set({
      vatNumber: '310999999900003',
      crNumber: '1010999999',
      buildingNo: '7215',
      street: 'طريق الملك عبدالله',
      district: 'حي الورود',
      city: 'الرياض',
      postalCode: '12253',
      phone: '0110000000',
      email: 'info@ofoq.example',
      website: 'ofoq.example'
    })
    .where(eq(organisations.id, me.orgId))
    .returning();
  return saved;
});

const roles = await withContext(me, rolesWithPermissions);
for (const person of team) await createMember({ ...person, password }, me.orgId, roles.find((role) => role.nameEn === person.role)!.id, me.userId);
await owner.query(`update members set status = 'disabled' where user_id = (select id from users where email = 'former@ofoq.example')`);

// The same numbers every time, so screenshots and tests can rely on them.
let state = 20260101;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const demo: Demo = {
  me,
  ctx: { org, user: { id: me.userId, name: first.name, email: first.email, twoFactorEnabled: false } },
  today: todayIn(org.timezone),
  random,
  pick: (items) => items[Math.floor(random() * items.length)],
  between: (from, to) => from + Math.floor(random() * (to - from + 1)),
  asOwner: async (sql, values) => (await owner.query(sql, values)).rows
};
// Requirements first: quotations use the invoicing demo data.
const ordered: string[] = [];
const add = (key: string) => {
  if (ordered.includes(key)) return;
  for (const needed of modules.find((module) => module.key === key)?.requires ?? []) add(needed);
  ordered.push(key);
};
for (const { key } of modules) add(key);
for (const key of ordered) {
  const file = new URL(`../src/modules/${key}/seed.ts`, import.meta.url);
  if (existsSync(file)) await ((await import(file.href)) as { seed: (demo: Demo) => Promise<void> }).seed(demo);
}

await owner.end();
await closeDb();
console.log(`\nDemo company created. Sign in with password: ${password}\n`);
for (const person of people) console.log(`  ${person.email.padEnd(28)} ${person.role}`);
