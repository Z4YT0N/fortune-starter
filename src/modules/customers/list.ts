import 'server-only';
import { count, isNotNull, isNull, inArray } from 'drizzle-orm';
import { defineList } from '@/core/lists/define-list';
import { customers } from './schema';

export const customersList = defineList({
  key: 'customers',
  permission: 'customers.read',
  id: customers.id,
  sortable: { name: customers.name, city: customers.city, createdAt: customers.createdAt },
  defaultSort: '-createdAt',
  search: customers.searchText,
  base: (state) => (state.filters.archived?.includes('yes') ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt)),
  filters: {
    type: (values) =>
      inArray(
        customers.type,
        values.filter((value) => value === 'business' || value === 'individual')
      ),
    archived: () => undefined
  },
  rows: (tx, { where, orderBy, limit, offset }) =>
    tx
      .select({
        id: customers.id,
        type: customers.type,
        name: customers.name,
        nameEn: customers.nameEn,
        phone: customers.phone,
        email: customers.email,
        vatNumber: customers.vatNumber,
        city: customers.city,
        archivedAt: customers.archivedAt,
        createdAt: customers.createdAt
      })
      .from(customers)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
  count: async (tx, where) => (await tx.select({ n: count() }).from(customers).where(where))[0].n,
  export: [
    { label: 'customers.fields.name', value: (row) => row.name, width: 32 },
    { label: 'customers.fields.nameEn', value: (row) => row.nameEn, width: 32 },
    { label: 'customers.fields.phone', value: (row) => row.phone, width: 18 },
    { label: 'customers.fields.email', value: (row) => row.email, width: 28 },
    { label: 'customers.fields.vatNumber', value: (row) => row.vatNumber, width: 20 },
    { label: 'customers.fields.city', value: (row) => row.city, width: 16 }
  ]
});

export type CustomerRow = Awaited<ReturnType<typeof customersList.rows>>[number];
