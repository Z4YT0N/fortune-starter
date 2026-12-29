import { sql } from 'drizzle-orm';
import { boolean, check, numeric, pgTable, text, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../db/columns';
import { can, isMember, tenantPolicies } from '../db/rls';
import { organisations } from '../organisations/schema';

/** VAT rates offered on products and document lines. Documents copy the figures, never point at them. */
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
    uniqueIndex('tax_rates_one_default')
      .on(t.orgId)
      .where(sql`is_default`),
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
