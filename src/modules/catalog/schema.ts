import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid
} from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, isMember, tenantPolicies } from '../../core/db/rls';
import { organisations } from '../../core/organisations/schema';

export const taxRates = pgTable(
  'tax_rates',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    name: text('name').notNull(),
    nameEn: text('name_en'),
    /** Percent: 15.00 is fifteen percent. */
    rate: numeric('rate', { precision: 5, scale: 2 }).notNull(),
    /** ZATCA VAT category: S standard, Z zero-rated, E exempt, O outside the scope of VAT. */
    category: text('category', { enum: ['S', 'Z', 'E', 'O'] }).notNull(),
    /** Required by ZATCA for every category except S. */
    reasonCode: text('reason_code'),
    reason: text('reason'),
    reasonEn: text('reason_en'),
    isDefault: boolean('is_default').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt()
  },
  (t) => [
    unique('tax_rates_org_id_key').on(t.orgId, t.id),
    check('tax_rates_rate_range', sql`rate >= 0 and rate <= 100`),
    check('tax_rates_category_check', sql`category in ('S', 'Z', 'E', 'O')`),
    check('tax_rates_zero_when_not_standard', sql`category = 'S' or (rate = 0 and reason is not null)`),
    ...tenantPolicies('tax_rates', {
      read: isMember,
      insert: can('settings.manage'),
      update: can('settings.manage')
    })
  ]
);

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
