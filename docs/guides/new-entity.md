# Add an entity, from table to screen

A complete example: **suppliers**, with a name, phone, city and notes. A person with the right permission can list,
search, filter, export, add, edit and archive them. It takes about half an hour by hand.

The code below is complete, and CI checks it: `pnpm check:guide` puts these files into a copy of the project and runs the
type check, the lint and the tests. To start your own entity, copy the files and replace `suppliers`, `supplier` and
`Suppliers`.

## 1. The table

`tenantPolicies` writes the rules of the database: rows of the current organisation only, and a permission for each
operation. An operation you leave out is refused. There is no `delete` here, because suppliers are archived.

```ts file=src/modules/suppliers/schema.ts
import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, tenantPolicies } from '../../core/db/rls';
import { organisations } from '../../core/organisations/schema';

export const suppliers = pgTable(
  'suppliers',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    name: text('name').notNull(),
    phone: text('phone'),
    city: text('city'),
    notes: text('notes'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(sql`app.normalize_text(name || ' ' || coalesce(phone, '') || ' ' || coalesce(city, ''))`)
  },
  (t) => [
    // Lets another table point here with (org_id, supplier_id), so it cannot point into another organisation.
    unique('suppliers_org_id_key').on(t.orgId, t.id),
    index('suppliers_org_created_idx').on(t.orgId, t.createdAt.desc()),
    index('suppliers_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    ...tenantPolicies('suppliers', {
      read: can('suppliers.read'),
      insert: can('suppliers.write'),
      update: can('suppliers.write')
    })
  ]
);
```

Schema files use relative imports, because drizzle-kit reads them without the `@/` alias.

## 2. What the module says about itself

Permissions, menu, and the routes that belong to it.

```ts file=src/modules/suppliers/module.ts
import { IconTruckDelivery } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'suppliers',
  routes: ['(app)/suppliers'],
  permissions: [{ key: 'suppliers.read' }, { key: 'suppliers.write', requires: ['suppliers.read'] }],
  nav: [{ href: '/suppliers', label: 'suppliers.nav', icon: IconTruckDelivery, permission: 'suppliers.read', group: 'sales' }]
} satisfies ModuleManifest;
```

## 3. The input

One schema for the form and the server. A message is a key under `validation` in `src/messages`.

```ts file=src/modules/suppliers/input.ts
import { optionalText, text, z } from '@/lib/validation';

export const supplierInput = z.object({
  name: text(200),
  phone: optionalText(30),
  city: optionalText(80),
  notes: optionalText(2000)
});
```

## 4. The list

One definition gives the page, the Excel file and the limits on what may be sorted and filtered.

```ts file=src/modules/suppliers/list.ts
import 'server-only';
import { count, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import { defineList } from '@/core/lists/define-list';
import { suppliers } from './schema';

export const suppliersList = defineList({
  key: 'suppliers',
  permission: 'suppliers.read',
  id: suppliers.id,
  sortable: { name: suppliers.name, city: suppliers.city, createdAt: suppliers.createdAt },
  defaultSort: '-createdAt',
  search: suppliers.searchText,
  base: (state) => (state.filters.archived?.includes('yes') ? isNotNull(suppliers.archivedAt) : isNull(suppliers.archivedAt)),
  filters: { archived: () => undefined },
  rows: (tx, { where, orderBy, limit, offset }) =>
    tx
      .select()
      .from(suppliers)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
  count: async (tx, where) => (await tx.select({ n: count() }).from(suppliers).where(where))[0].n,
  export: [
    { label: 'suppliers.fields.name', value: (row) => row.name, width: 32 },
    { label: 'suppliers.fields.phone', value: (row) => row.phone },
    { label: 'suppliers.fields.city', value: (row) => row.city }
  ]
});
export type SupplierRow = Awaited<ReturnType<typeof suppliersList.rows>>[number];

export async function supplierById(tx: Tx, id: string) {
  const [row] = await tx.select().from(suppliers).where(eq(suppliers.id, id));
  return row ?? null;
}
```

## 5. The actions

`defineAction` checks the session, the permission and the input, and opens one transaction. The change and its audit
entry are saved together or not at all.

```ts file=src/modules/suppliers/actions.ts
'use server';

import { eq } from 'drizzle-orm';
import { changesBetween } from '@/core/audit/audit';
import { defineAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { id, z } from '@/lib/validation';
import { supplierInput } from './input';
import { suppliers } from './schema';

export const saveSupplier = defineAction(
  { permission: 'suppliers.write', input: z.object({ id: id().optional(), values: supplierInput }) },
  async ({ ctx, tx, input, audit }) => {
    if (!input.id) {
      const [made] = await tx
        .insert(suppliers)
        .values({ ...input.values, orgId: ctx.org.id, createdBy: ctx.user.id })
        .returning();
      await audit({ action: 'supplier.created', entity: { type: 'supplier', id: made.id, label: made.name } });
      return { id: made.id };
    }
    const [before] = await tx.select().from(suppliers).where(eq(suppliers.id, input.id));
    if (!before) throw new AppError('not_found');
    const [after] = await tx.update(suppliers).set(input.values).where(eq(suppliers.id, input.id)).returning();
    await audit({ action: 'supplier.updated', entity: { type: 'supplier', id: after.id, label: after.name }, changes: changesBetween(before, after) });
    return { id: after.id };
  }
);

export const setSupplierArchived = defineAction(
  { permission: 'suppliers.write', input: z.object({ id: id(), archived: z.boolean() }) },
  async ({ tx, input, audit }) => {
    const [row] = await tx
      .update(suppliers)
      .set({ archivedAt: input.archived ? new Date() : null })
      .where(eq(suppliers.id, input.id))
      .returning();
    if (!row) throw new AppError('not_found');
    await audit({ action: input.archived ? 'supplier.archived' : 'supplier.restored', entity: { type: 'supplier', id: row.id, label: row.name } });
  }
);
```

## 6. The screens

```tsx file=src/modules/suppliers/components/suppliers-table.tsx
'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { buttonVariants } from '@/components/ui/button';
import { Ltr, Name } from '@/components/values';
import type { SupplierRow } from '../list';

export function SuppliersTable({ data, views, canWrite }: { data: ListData<SupplierRow>; views: SavedView[]; canWrite: boolean }) {
  const t = useTranslations('suppliers');
  const table = useTranslations('table');
  return (
    <DataTable
      list='suppliers'
      data={data}
      views={views}
      href={canWrite ? (row) => `/suppliers/${row.id}` : undefined}
      columns={[
        { key: 'name', label: t('fields.name'), sortable: true, fixed: true, phone: 'title', cell: (row) => <Name>{row.name}</Name> },
        { key: 'phone', label: t('fields.phone'), phone: 'meta', cell: (row) => row.phone && <Ltr>{row.phone}</Ltr> },
        { key: 'city', label: t('fields.city'), sortable: true, phone: 'meta', cell: (row) => row.city }
      ]}
      filters={[{ key: 'archived', label: table('archivedOnly'), kind: 'switch' }]}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/suppliers/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}
```

`Ltr` keeps phone numbers and codes readable inside Arabic. `Name` is for text people typed, in either language.
`phone:` places a column on small screens, where each row becomes a card.

```tsx file=src/modules/suppliers/components/supplier-form.tsx
'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Panel } from '@/components/page';
import { submitProps, useActionForm } from '@/lib/form';
import { saveSupplier } from '../actions';
import { supplierInput } from '../input';
import type { SupplierRow } from '../list';

export function SupplierForm({ supplier }: { supplier?: SupplierRow }) {
  const t = useTranslations('suppliers');
  const common = useTranslations('common');
  const router = useRouter();
  const defaultValues: z.input<typeof supplierInput> = {
    name: supplier?.name ?? '',
    phone: supplier?.phone ?? '',
    city: supplier?.city ?? '',
    notes: supplier?.notes ?? ''
  };
  const form = useActionForm({
    schema: supplierInput,
    defaultValues,
    action: (values) => saveSupplier({ id: supplier?.id, values }),
    onSuccess: () => {
      toast.success(common('saved'));
      router.push('/suppliers');
    }
  });
  return (
    <Panel>
      <form {...submitProps(form)} className='space-y-4'>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-3'>
          <form.AppField name='name'>{(field) => <field.TextField label={t('fields.name')} required autoFocus={!supplier} />}</form.AppField>
          <form.AppField name='phone'>{(field) => <field.TextField ltr type='tel' label={t('fields.phone')} />}</form.AppField>
          <form.AppField name='city'>{(field) => <field.TextField label={t('fields.city')} />}</form.AppField>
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

```tsx file=src/modules/suppliers/components/archive-supplier.tsx
'use client';

import { useTranslations } from 'next-intl';
import { LoadingButton } from '@/components/ui/loading-button';
import { useAction } from '@/hooks/use-action';
import { setSupplierArchived } from '../actions';

export function ArchiveSupplier({ id, archived }: { id: string; archived: boolean }) {
  const common = useTranslations('common');
  const { run, pending } = useAction(setSupplierArchived, { done: common(archived ? 'restored' : 'archived') });
  return (
    <LoadingButton variant='outline' loading={pending} disabled={pending} onClick={() => run({ id, archived: !archived })}>
      {common(archived ? 'restore' : 'archive')}
    </LoadingButton>
  );
}
```

## 7. The pages

`definePage` is not optional: a test fails for a page without it.

```tsx file=src/app/(app)/suppliers/page.tsx
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { SuppliersTable } from '@/modules/suppliers/components/suppliers-table';
import { suppliersList } from '@/modules/suppliers/list';

export default definePage({ permission: 'suppliers.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('suppliers'), loadList(ctx, suppliersList, search), listViews(ctx, 'suppliers')]);
  const canWrite = ctx.can('suppliers.write');
  return (
    <>
      <PageHeader title={t('nav')}>
        {canWrite && (
          <Link href='/suppliers/new' className={buttonVariants()}>
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <SuppliersTable data={data} views={views} canWrite={canWrite} />
    </>
  );
});
```

```tsx file=src/app/(app)/suppliers/new/page.tsx
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { SupplierForm } from '@/modules/suppliers/components/supplier-form';

export default definePage({ permission: 'suppliers.write' }, async () => {
  const t = await getTranslations('suppliers');
  return (
    <>
      <PageHeader title={t('new')} back={{ href: '/suppliers', label: t('nav') }} />
      <SupplierForm />
    </>
  );
});
```

```tsx file=src/app/(app)/suppliers/[id]/page.tsx
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { isId } from '@/lib/validation';
import { ArchiveSupplier } from '@/modules/suppliers/components/archive-supplier';
import { SupplierForm } from '@/modules/suppliers/components/supplier-form';
import { supplierById } from '@/modules/suppliers/list';

export default definePage({ permission: 'suppliers.write' }, async ({ ctx, params }) => {
  const supplier = isId(params.id) ? await withOrg(ctx, (tx) => supplierById(tx, params.id)) : null;
  if (!supplier) notFound();
  const t = await getTranslations('suppliers');
  return (
    <>
      <PageHeader title={<Name>{supplier.name}</Name>} back={{ href: '/suppliers', label: t('nav') }}>
        <ArchiveSupplier id={supplier.id} archived={Boolean(supplier.archivedAt)} />
      </PageHeader>
      <SupplierForm supplier={supplier} />
    </>
  );
});
```

## 8. The server side of the module

Lists that can be exported, and global search. Overview blocks, jobs, documents and settings sections go here too: see
`src/modules/types.ts`.

```ts file=src/modules/suppliers/server.ts
import 'server-only';
import { desc } from 'drizzle-orm';
import { matches } from '@/core/lists/define-list';
import type { ModuleServer } from '../types';
import { suppliersList } from './list';
import { suppliers } from './schema';

export default {
  lists: [suppliersList],
  search: [
    {
      group: 'suppliers.nav',
      permission: 'suppliers.read',
      find: async (tx, q) => {
        const rows = await tx.select().from(suppliers).where(matches(suppliers.searchText, q)).orderBy(desc(suppliers.createdAt)).limit(5);
        return rows.map((row) => ({ id: row.id, title: row.name, subtitle: row.city, href: `/suppliers?q=${encodeURIComponent(row.name)}` }));
      }
    }
  ]
} satisfies ModuleServer;
```

## 9. The texts

```json file=src/modules/suppliers/messages/ar.json
{
  "nav": "الموردون",
  "new": "مورد جديد",
  "empty": "لا يوجد موردون بعد",
  "emptyText": "أضف أول مورد لتجده هنا.",
  "fields": { "name": "الاسم", "phone": "الهاتف", "city": "المدينة", "notes": "ملاحظات" }
}
```

```json file=src/modules/suppliers/messages/en.json
{
  "nav": "Suppliers",
  "new": "New supplier",
  "empty": "No suppliers yet",
  "emptyText": "Add the first one to see it here.",
  "fields": { "name": "Name", "phone": "Phone", "city": "City", "notes": "Notes" }
}
```

The names of the permission area and of the audit entries belong to the platform's own files. Add to
`src/messages/ar.json` and `en.json`:

```json merge=src/messages/ar.json
{
  "permissions": { "areas": { "suppliers": "الموردون" } },
  "audit": {
    "entities": { "supplier": "الموردون" },
    "actions": { "supplier": { "created": "أضاف موردًا", "updated": "عدّل موردًا", "archived": "أرشف موردًا", "restored": "استعاد موردًا" } }
  }
}
```

```json merge=src/messages/en.json
{
  "permissions": { "areas": { "suppliers": "Suppliers" } },
  "audit": {
    "entities": { "supplier": "Suppliers" },
    "actions": { "supplier": { "created": "added a supplier", "updated": "changed a supplier", "archived": "archived a supplier", "restored": "restored a supplier" } }
  }
}
```

## 10. Register it

One line in each file. The place in `index.ts` is the place in the menu.

- `src/modules/index.ts`: import `./suppliers/module` as `suppliers` and add it to `modules`
- `src/modules/server.ts`: import `./suppliers/server` as `suppliers` and add it to `moduleServers`
- `src/modules/schema.ts`: `export * from './suppliers/schema';`
- `src/modules/messages.ts`: the type import, the line in `ModuleMessages`, and the line in `loaders`

## 11. The migration

```bash
pnpm db:generate --name suppliers
```

Read the new file in `drizzle/`. It must contain `ENABLE ROW LEVEL SECURITY` and the policies. Restart `pnpm dev`; it
applies the migration. The owner sees the new menu item at once. Give the other roles their permissions in the matrix, or
add `suppliers.*` to `src/core/permissions/default-roles.ts` for organisations created later.

## 12. A test

The general tests already cover the new table: `tests/integration/isolation.test.ts` fails when a table has no rules or
shows rows of another organisation. Test what is particular to yours.

```ts file=src/modules/suppliers/tests/suppliers.integration.test.ts
import { expect, it } from 'vitest';
import { as, DENIED, expectCode, newMember, newOrg } from '@tests/integration/helpers';
import { suppliers } from '../schema';

it('suppliers are read and written with their own permissions, and nobody deletes them', async () => {
  const org = await newOrg();
  const [supplier] = await as(org, (tx) => tx.insert(suppliers).values({ orgId: org.orgId, name: 'مورد الاختبار' }).returning());
  const reader = await newMember(org.orgId, ['suppliers.read']);
  const outsider = await newMember(org.orgId, ['customers.read']);
  expect(await as(reader, (tx) => tx.select().from(suppliers))).toMatchObject([{ id: supplier.id }]);
  expect(await as(outsider, (tx) => tx.select().from(suppliers))).toEqual([]);
  await expectCode(
    as(reader, (tx) => tx.insert(suppliers).values({ orgId: org.orgId, name: 'x' })),
    DENIED
  );
  expect(await as(org, (tx) => tx.delete(suppliers).returning())).toEqual([]);
});
```

## When it needs more

| Need | Look at |
|---|---|
| Money and documents | `src/modules/quotations`: priced lines, PDF, conversion |
| A rule the database must keep | `guards.sql` in `src/modules/invoicing`. Add it to the migration with `pnpm drizzle-kit generate --custom` |
| Attachments | `fileScopes` in a module's `server.ts`, and `<Attachments>` on a page |
| Work in the background, or every day | `src/modules/invoicing/jobs.ts` |
| A block on the overview | `overview` in `src/modules/reports/server.ts` |
| A page for people without an account | `definePublicPage({ because: '...' })` |
