import 'server-only';
import { count, inArray, isNotNull, isNull } from 'drizzle-orm';
import { taxRates } from '@/core/documents/schema';
import { defineList } from '@/core/lists/define-list';
import { products } from './schema';

export const productsList = defineList({
  key: 'products',
  permission: 'products.read',
  id: products.id,
  sortable: { name: products.name, sku: products.sku, unitPrice: products.unitPrice, createdAt: products.createdAt },
  defaultSort: 'name',
  search: products.searchText,
  base: (state) => (state.filters.archived?.includes('yes') ? isNotNull(products.archivedAt) : isNull(products.archivedAt)),
  filters: {
    kind: (values) =>
      inArray(
        products.kind,
        values.filter((value) => value === 'product' || value === 'service')
      ),
    archived: () => undefined
  },
  rows: async (tx, { where, orderBy, limit, offset }) => {
    const page = await tx
      .select()
      .from(products)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);
    const rates = new Map((await tx.select().from(taxRates)).map((rate) => [rate.id, rate]));
    return page.map(({ searchText: _, orgId: __, ...row }) => {
      const tax = rates.get(row.taxRateId)!;
      return { ...row, taxName: tax.name, taxNameEn: tax.nameEn, taxRate: tax.rate };
    });
  },
  count: async (tx, where) => (await tx.select({ n: count() }).from(products).where(where))[0].n,
  export: [
    { label: 'catalog.fields.name', value: (row) => row.name, width: 36 },
    { label: 'catalog.fields.nameEn', value: (row) => row.nameEn, width: 36 },
    { label: 'catalog.fields.sku', value: (row) => row.sku, width: 16 },
    { label: 'catalog.fields.unit', value: (row) => row.unit, width: 12 },
    { label: 'catalog.fields.unitPrice', value: (row) => Number(row.unitPrice), type: 'money', width: 14 },
    { label: 'catalog.fields.tax', value: (row) => Number(row.taxRate), type: 'number', width: 10 }
  ]
});

export type ProductRow = Awaited<ReturnType<typeof productsList.rows>>[number];
