import { sql } from 'drizzle-orm';
import { check, foreignKey, index, numeric, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, tenantPolicies } from '../../core/db/rls';
import { taxRates } from '../../core/documents/schema';
import { organisations } from '../../core/organisations/schema';

export const products = pgTable(
  'products',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    kind: text('kind', { enum: ['product', 'service'] }).notNull(),
    name: text('name').notNull(),
    nameEn: text('name_en'),
    sku: text('sku'),
    description: text('description'),
    unit: text('unit').notNull(),
    /** Before VAT, in the organisation's base currency. Exact decimal, not minor units. */
    unitPrice: numeric('unit_price', { precision: 18, scale: 4 }).notNull(),
    taxRateId: uuid('tax_rate_id').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(
      sql`app.normalize_text(name || ' ' || coalesce(name_en, '') || ' ' || coalesce(sku, ''))`
    )
  },
  (t) => [
    unique('products_org_id_key').on(t.orgId, t.id),
    unique('products_org_sku_key').on(t.orgId, t.sku),
    foreignKey({ columns: [t.orgId, t.taxRateId], foreignColumns: [taxRates.orgId, taxRates.id] }),
    index('products_org_created_idx').on(t.orgId, t.createdAt.desc()),
    index('products_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    check('products_kind_check', sql`kind in ('product', 'service')`),
    check('products_price_check', sql`unit_price >= 0`),
    ...tenantPolicies('products', {
      read: can('products.read'),
      insert: can('products.write'),
      update: can('products.write')
    })
  ]
);
