# Add an entity, from table to screen

A complete example: **maintenance visits** to customers, with a day, a technician, a status and notes. A person with the
right permission can list, search, filter, export, add and edit them.

The code below is complete, and CI checks it: `pnpm check:guide` puts these files into a copy of the project and runs the
type check, the lint and the tests. To start your own entity, copy the files and replace `visits`, `visit` and `Visits`.
Use one word if you can; the name becomes a folder, an address and a table. Leave out the lines about customers if yours
belongs to nobody.

## 1. The table

`tenantPolicies` writes the rules of the database: rows of the current organisation only, and a permission for each
operation. An operation you leave out is refused. There is no `delete` here, because a visit is cancelled.

```ts file=src/modules/visits/status.ts
/** In its own file, because the table, the form and the list all need it. */
export const VISIT_STATUSES = ['planned', 'done', 'cancelled'] as const;
```

```ts file=src/modules/visits/schema.ts
import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, tenantPolicies } from '../../core/db/rls';
import { organisations } from '../../core/organisations/schema';
import { customers } from '../customers/schema';
import { VISIT_STATUSES } from './status';

export const visits = pgTable(
  'visits',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    customerId: uuid('customer_id').notNull(),
    visitDate: date('visit_date').notNull(),
    technician: text('technician').notNull(),
    status: text('status', { enum: VISIT_STATUSES }).notNull().default('planned'),
    notes: text('notes'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(sql`app.normalize_text(technician || ' ' || coalesce(notes, ''))`)
  },
  (t) => [
    // Lets another table point here in the same way as the next line does.
    unique('visits_org_id_key').on(t.orgId, t.id),
    // With org_id, so a visit cannot point at a customer of another organisation.
    foreignKey({ columns: [t.orgId, t.customerId], foreignColumns: [customers.orgId, customers.id] }),
    index('visits_org_date_idx').on(t.orgId, t.visitDate.desc()),
    index('visits_customer_idx').on(t.orgId, t.customerId),
    index('visits_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    check('visits_status_check', sql`status in ('planned', 'done', 'cancelled')`),
    ...tenantPolicies('visits', {
      read: can('visits.read'),
      insert: can('visits.write'),
      update: can('visits.write')
    })
  ]
);
```

Schema files use relative imports, because drizzle-kit reads them without the `@/` alias.

## 2. What the module says about itself

Permissions, menu, and the routes that belong to it. `visits.read` requires `customers.read`: without it the join in the
list below would find no customer, and the list would be empty. The menu groups are `sales`, `finance` and `admin`.

```ts file=src/modules/visits/module.ts
import { IconTool } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'visits',
  requires: ['customers'],
  routes: ['(app)/visits'],
  permissions: [
    { key: 'visits.read', requires: ['customers.read'] },
    { key: 'visits.write', requires: ['visits.read'] }
  ],
  nav: [{ href: '/visits', label: 'visits.nav', icon: IconTool, permission: 'visits.read', group: 'sales' }]
} satisfies ModuleManifest;
```

## 3. The input

One schema for the form and the server. A message is a key under `validation` in `src/messages`.

```ts file=src/modules/visits/input.ts
import { day, id, optionalText, text, z } from '@/lib/validation';
import { VISIT_STATUSES } from './status';

export const visitInput = z.object({
  customerId: id(),
  visitDate: day(),
  technician: text(120),
  status: z.enum(VISIT_STATUSES),
  notes: optionalText(2000)
});
```

## 4. The list

One definition gives the page, the Excel file and the limits on what may be sorted and filtered.

```ts file=src/modules/visits/list.ts
import 'server-only';
import { count, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import { defineList } from '@/core/lists/define-list';
import { customers } from '../customers/schema';
import { visits } from './schema';
import { VISIT_STATUSES } from './status';

const columns = {
  id: visits.id,
  visitDate: visits.visitDate,
  technician: visits.technician,
  status: visits.status,
  notes: visits.notes,
  customer: { id: customers.id, name: customers.name, nameEn: customers.nameEn }
};
/** What the search looks at: the visit and its customer. */
export const visitSearch = sql`(${customers.searchText} || ' ' || ${visits.searchText})`;

export const visitsList = defineList({
  key: 'visits',
  permission: 'visits.read',
  id: visits.id,
  sortable: { customer: customers.name, visitDate: visits.visitDate, technician: visits.technician },
  defaultSort: '-visitDate',
  search: visitSearch,
  filters: {
    status: (values) =>
      inArray(
        visits.status,
        VISIT_STATUSES.filter((status) => values.includes(status))
      )
  },
  rows: (tx, { where, orderBy, limit, offset }) =>
    tx
      .select(columns)
      .from(visits)
      .innerJoin(customers, eq(customers.id, visits.customerId))
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
  // The same join as above: the search reads the customer too.
  count: async (tx, where) => (await tx.select({ n: count() }).from(visits).innerJoin(customers, eq(customers.id, visits.customerId)).where(where))[0].n,
  export: [
    { label: 'visits.fields.customer', value: (row) => row.customer.name, width: 32 },
    { label: 'visits.fields.visitDate', value: (row) => row.visitDate, type: 'day', width: 14 },
    { label: 'visits.fields.technician', value: (row) => row.technician, width: 24 },
    { label: 'visits.fields.status', value: (row, text) => text(`visits.statuses.${row.status}`), width: 14 },
    { label: 'visits.fields.notes', value: (row) => row.notes, width: 40 }
  ]
});
export type VisitRow = Awaited<ReturnType<typeof visitsList.rows>>[number];

export async function visitById(tx: Tx, id: string) {
  const [row] = await tx.select(columns).from(visits).innerJoin(customers, eq(customers.id, visits.customerId)).where(eq(visits.id, id));
  return row ?? null;
}
```

## 5. The action

`defineAction` checks the session, the permission and the input, and opens one transaction. The change and its audit
entry are saved together or not at all.

```ts file=src/modules/visits/actions.ts
'use server';

import { eq } from 'drizzle-orm';
import { changesBetween } from '@/core/audit/audit';
import { defineAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { formatDay } from '@/lib/dates';
import { id, z } from '@/lib/validation';
import { customerById } from '../customers/queries';
import { visitInput } from './input';
import { visits } from './schema';

export const saveVisit = defineAction(
  { permission: 'visits.write', input: z.object({ id: id().optional(), values: visitInput }) },
  async ({ ctx, tx, input, audit }) => {
    const customer = await customerById(tx, input.values.customerId);
    if (!customer) throw new AppError('customer_missing', {}, { customerId: 'required' });
    const label = `${customer.name} ${formatDay(input.values.visitDate)}`;
    if (!input.id) {
      const [made] = await tx
        .insert(visits)
        .values({ ...input.values, orgId: ctx.org.id, createdBy: ctx.user.id })
        .returning();
      await audit({ action: 'visit.created', entity: { type: 'visit', id: made.id, label } });
      return { id: made.id };
    }
    const [before] = await tx.select().from(visits).where(eq(visits.id, input.id));
    if (!before) throw new AppError('not_found');
    const [after] = await tx.update(visits).set(input.values).where(eq(visits.id, input.id)).returning();
    await audit({ action: 'visit.updated', entity: { type: 'visit', id: after.id, label }, changes: changesBetween(before, after) });
    return { id: after.id };
  }
);
```

## 6. The screens

```tsx file=src/modules/visits/components/visits-table.tsx
'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Status, type Tone } from '@/components/status';
import { buttonVariants } from '@/components/ui/button';
import { Day, Name } from '@/components/values';
import { localName } from '@/lib/text';
import type { VisitRow } from '../list';
import { VISIT_STATUSES } from '../status';

const TONES: Record<VisitRow['status'], Tone> = { planned: 'info', done: 'success', cancelled: 'neutral' };

export function VisitsTable({ data, views, canWrite }: { data: ListData<VisitRow>; views: SavedView[]; canWrite: boolean }) {
  const t = useTranslations('visits');
  const locale = useLocale();
  return (
    <DataTable
      list='visits'
      data={data}
      views={views}
      href={canWrite ? (row) => `/visits/${row.id}` : undefined}
      columns={[
        {
          key: 'customer',
          label: t('fields.customer'),
          sortable: true,
          fixed: true,
          phone: 'title',
          cell: (row) => <Name>{localName(row.customer, locale)}</Name>
        },
        { key: 'visitDate', label: t('fields.visitDate'), sortable: true, phone: 'meta', cell: (row) => <Day value={row.visitDate} /> },
        { key: 'technician', label: t('fields.technician'), sortable: true, phone: 'meta', cell: (row) => <Name>{row.technician}</Name> },
        { key: 'status', label: t('fields.status'), phone: 'value', cell: (row) => <Status tone={TONES[row.status]}>{t(`statuses.${row.status}`)}</Status> }
      ]}
      filters={[
        { key: 'status', label: t('fields.status'), kind: 'choice', options: VISIT_STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) })) }
      ]}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/visits/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}
```

`Name` is for text people typed, in either language. `Ltr` keeps phone numbers and codes readable inside Arabic.
`phone:` places a column on small screens, where each row becomes a card. `fixed` columns cannot be hidden.

```tsx file=src/modules/visits/components/visit-form.tsx
'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Panel } from '@/components/page';
import { submitProps, useActionForm } from '@/lib/form';
import { CustomerPicker } from '@/modules/customers/components/customer-picker';
import { saveVisit } from '../actions';
import { visitInput } from '../input';
import type { VisitRow } from '../list';
import { VISIT_STATUSES } from '../status';

export function VisitForm({ visit, today, canCreateCustomer }: { visit?: VisitRow; today: string; canCreateCustomer: boolean }) {
  const t = useTranslations('visits');
  const common = useTranslations('common');
  const router = useRouter();
  const defaultValues: z.input<typeof visitInput> = {
    customerId: visit?.customer.id ?? '',
    visitDate: visit?.visitDate ?? today,
    technician: visit?.technician ?? '',
    status: visit?.status ?? 'planned',
    notes: visit?.notes ?? ''
  };
  const form = useActionForm({
    schema: visitInput,
    defaultValues,
    action: (values) => saveVisit({ id: visit?.id, values }),
    onSuccess: () => {
      toast.success(common('saved'));
      router.push('/visits');
    }
  });
  return (
    <Panel>
      <form {...submitProps(form)} className='space-y-4'>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2'>
          <form.AppField name='customerId'>{() => <CustomerPicker initial={visit?.customer ?? null} canCreate={canCreateCustomer} />}</form.AppField>
          <form.AppField name='visitDate'>{(field) => <field.DayField label={t('fields.visitDate')} required />}</form.AppField>
          <form.AppField name='technician'>{(field) => <field.TextField label={t('fields.technician')} required />}</form.AppField>
          <form.AppField name='status'>
            {(field) => <field.SelectField label={t('fields.status')} options={VISIT_STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) }))} />}
          </form.AppField>
        </div>
        <form.AppField name='notes'>{(field) => <field.TextareaField label={t('fields.notes')} rows={3} />}</form.AppField>
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </form>
    </Panel>
  );
}
```

All field components are in `src/components/forms/fields.tsx`. A picker for another entity is a copy of `customer-picker.tsx`
with a route like `src/app/api/pickers`.

## 7. The pages

`definePage` is not optional: a test fails for a page without it.

```tsx file=src/app/(app)/visits/page.tsx
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { VisitsTable } from '@/modules/visits/components/visits-table';
import { visitsList } from '@/modules/visits/list';

export default definePage({ permission: 'visits.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('visits'), loadList(ctx, visitsList, search), listViews(ctx, 'visits')]);
  const canWrite = ctx.can('visits.write');
  return (
    <>
      <PageHeader title={t('nav')}>
        {canWrite && (
          <Link href='/visits/new' className={buttonVariants()}>
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <VisitsTable data={data} views={views} canWrite={canWrite} />
    </>
  );
});
```

```tsx file=src/app/(app)/visits/new/page.tsx
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { todayIn } from '@/lib/dates';
import { VisitForm } from '@/modules/visits/components/visit-form';

export default definePage({ permission: 'visits.write' }, async ({ ctx }) => {
  const t = await getTranslations('visits');
  return (
    <>
      <PageHeader title={t('new')} back={{ href: '/visits', label: t('nav') }} />
      <VisitForm today={todayIn(ctx.org.timezone)} canCreateCustomer={ctx.can('customers.write')} />
    </>
  );
});
```

```tsx file=src/app/(app)/visits/[id]/page.tsx
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { todayIn } from '@/lib/dates';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { VisitForm } from '@/modules/visits/components/visit-form';
import { visitById } from '@/modules/visits/list';

export default definePage({ permission: 'visits.write' }, async ({ ctx, params }) => {
  const visit = isId(params.id) ? await withOrg(ctx, (tx) => visitById(tx, params.id)) : null;
  if (!visit) notFound();
  const t = await getTranslations('visits');
  return (
    <>
      <PageHeader title={<Name>{localName(visit.customer, ctx.locale)}</Name>} back={{ href: '/visits', label: t('nav') }} />
      <VisitForm visit={visit} today={todayIn(ctx.org.timezone)} canCreateCustomer={ctx.can('customers.write')} />
    </>
  );
});
```

## 8. The server side of the module

Lists that can be exported, and global search. Overview blocks, jobs, documents, attachments and settings sections go
here too: see `src/modules/types.ts`.

```ts file=src/modules/visits/server.ts
import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { matches } from '@/core/lists/define-list';
import { formatDay } from '@/lib/dates';
import { localName } from '@/lib/text';
import { customers } from '../customers/schema';
import type { ModuleServer } from '../types';
import { visitSearch, visitsList } from './list';
import { visits } from './schema';

export default {
  lists: [visitsList],
  search: [
    {
      group: 'visits.nav',
      permission: 'visits.read',
      find: async (tx, q, ctx) => {
        const rows = await tx
          .select({ id: visits.id, visitDate: visits.visitDate, technician: visits.technician, name: customers.name, nameEn: customers.nameEn })
          .from(visits)
          .innerJoin(customers, eq(customers.id, visits.customerId))
          .where(matches(visitSearch, q))
          .orderBy(desc(visits.visitDate))
          .limit(5);
        return rows.map((row) => ({
          id: row.id,
          title: `${localName(row, ctx.locale)} ${formatDay(row.visitDate)}`,
          subtitle: row.technician,
          href: `/visits?q=${encodeURIComponent(row.name)}`
        }));
      }
    }
  ]
} satisfies ModuleServer;
```

## 9. The texts

```json file=src/modules/visits/messages/ar.json
{
  "nav": "زيارات الصيانة",
  "new": "زيارة جديدة",
  "empty": "لا توجد زيارات بعد",
  "emptyText": "أضف أول زيارة لتجدها هنا.",
  "fields": { "customer": "العميل", "visitDate": "تاريخ الزيارة", "technician": "الفني", "status": "الحالة", "notes": "ملاحظات" },
  "statuses": { "planned": "مجدولة", "done": "منفذة", "cancelled": "ملغاة" }
}
```

```json file=src/modules/visits/messages/en.json
{
  "nav": "Maintenance visits",
  "new": "New visit",
  "empty": "No visits yet",
  "emptyText": "Add the first one to see it here.",
  "fields": { "customer": "Customer", "visitDate": "Visit date", "technician": "Technician", "status": "Status", "notes": "Notes" },
  "statuses": { "planned": "Planned", "done": "Done", "cancelled": "Cancelled" }
}
```

The name of the permission area and the words of the activity log belong to the platform's own files. Merge this into
`src/messages/ar.json` and `en.json`. `fields` and `values` name what `changesBetween` found; without them the log shows
the codes.

```json merge=src/messages/ar.json
{
  "permissions": { "areas": { "visits": "زيارات الصيانة" } },
  "audit": {
    "actions": { "visit": { "created": "أضاف زيارة", "updated": "عدّل زيارة" } },
    "fields": { "visitDate": "تاريخ الزيارة", "technician": "الفني" },
    "values": { "planned": "مجدولة", "done": "منفذة", "cancelled": "ملغاة" }
  }
}
```

```json merge=src/messages/en.json
{
  "permissions": { "areas": { "visits": "Maintenance visits" } },
  "audit": {
    "actions": { "visit": { "created": "added a visit", "updated": "changed a visit" } },
    "fields": { "visitDate": "Visit date", "technician": "Technician" },
    "values": { "planned": "Planned", "done": "Done", "cancelled": "Cancelled" }
  }
}
```

## 10. Demo data

`pnpm db:seed` runs this file by itself, after the modules it requires. The browser tests open the first record of every
list, so they need at least one.

```ts file=src/modules/visits/seed.ts
import { withContext } from '@/core/db/client';
import { addDays } from '@/lib/dates';
import { customers } from '../customers/schema';
import type { Demo } from '../types';
import { visits } from './schema';

export async function seed({ me, today, pick }: Demo) {
  await withContext(me, async (tx) => {
    const all = await tx.select({ id: customers.id }).from(customers).orderBy(customers.name);
    await tx.insert(visits).values(
      Array.from({ length: 30 }, (_, index) => {
        const days = (index - 22) * 5;
        return {
          orgId: me.orgId,
          createdBy: me.userId,
          customerId: pick(all).id,
          visitDate: addDays(today, days),
          technician: pick(['سعد الحربي', 'ماجد القرني', 'بندر الشهراني']),
          status: days >= 0 ? ('planned' as const) : ('done' as const)
        };
      })
    );
  });
}
```

## 11. Register it

One line in each file. The place in `index.ts` is the place in the menu.

- `src/modules/index.ts`: import `./visits/module` as `visits` and add it to `modules`
- `src/modules/server.ts`: import `./visits/server` as `visits` and add it to `moduleServers`
- `src/modules/schema.ts`: `export * from './visits/schema';`
- `src/modules/messages.ts`: the type import, the line in `ModuleMessages`, and the line in `loaders`

## 12. The migration

```bash
pnpm db:generate --name visits
```

Read the new file in `drizzle/`. It must contain `ENABLE ROW LEVEL SECURITY` and the policies. Restart `pnpm dev`; it
applies the migration. The owner sees the new menu item at once. Give the other roles their permissions in the matrix, or
add `visits.*` to `src/core/permissions/default-roles.ts` for organisations created later.

## 13. A test

The general tests already cover the new table: `tests/integration/isolation.test.ts` fails when a table has no rules or
shows rows of another organisation. Test what is particular to yours.

```ts file=src/modules/visits/tests/visits.integration.test.ts
import { expect, it } from 'vitest';
import { as, DENIED, expectCode, newMember, newOrg } from '@tests/integration/helpers';
import { customers } from '../../customers/schema';
import { visits } from '../schema';

type Org = Awaited<ReturnType<typeof newOrg>>;
const newVisit = async (org: Org) => {
  const [customer] = await as(org, (tx) => tx.insert(customers).values({ orgId: org.orgId, type: 'business', name: 'عميل الاختبار' }).returning());
  return { orgId: org.orgId, customerId: customer.id, visitDate: '2026-03-31', technician: 'فني الاختبار' };
};

it('visits are read and written with their own permissions, and nobody deletes them', async () => {
  const org = await newOrg();
  const values = await newVisit(org);
  const [visit] = await as(org, (tx) => tx.insert(visits).values(values).returning());
  const reader = await newMember(org.orgId, ['customers.read', 'visits.read']);
  const outsider = await newMember(org.orgId, ['customers.read']);
  expect(await as(reader, (tx) => tx.select().from(visits))).toMatchObject([{ id: visit.id, status: 'planned' }]);
  expect(await as(outsider, (tx) => tx.select().from(visits))).toEqual([]);
  await expectCode(
    as(reader, (tx) => tx.insert(visits).values(values)),
    DENIED
  );
  expect(await as(org, (tx) => tx.delete(visits).returning())).toEqual([]);
});

it('a visit cannot belong to a customer of another organisation', async () => {
  const [org, other] = [await newOrg(), await newOrg()];
  const foreign = await newVisit(other);
  // 23503: the foreign key is violated.
  await expectCode(
    as(org, (tx) => tx.insert(visits).values({ ...foreign, orgId: org.orgId })),
    '23503'
  );
});
```

Then the list under "Done means" in `AGENTS.md`.

## When it needs more

| Need | Look at |
|---|---|
| Money and documents | `src/modules/invoicing`: priced lines, PDF, numbers |
| A rule the database must keep | `guards.sql` in `src/modules/invoicing`. Add it to the migration with `pnpm drizzle-kit generate --custom` |
| Archive instead of delete | `src/modules/customers`: `archivedAt`, the `archived` filter, the action |
| Attachments | `fileScopes` in a module's `server.ts`, and `<Attachments>` on a page |
| Work in the background, or every day | `src/modules/invoicing/jobs.ts` |
| A block on the overview | `overview` in `src/modules/invoicing/server.tsx` |
| A block on the customer's page | `customerPanels` in `src/modules/invoicing/server.tsx` |
| A page for people without an account | `definePublicPage({ because: '...' })` |
