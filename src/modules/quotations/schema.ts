import { sql } from 'drizzle-orm';
import { bigint, check, date, foreignKey, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, tenantPolicies } from '../../core/db/rls';
import { documentColumns, lineColumns } from '../../core/documents/columns';
import { taxRates } from '../../core/documents/schema';
import { organisations } from '../../core/organisations/schema';
import { products } from '../catalog/schema';
import { customers } from '../customers/schema';

export const quotations = pgTable(
  'quotations',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    /** Given by the database when the quotation is created. */
    seq: bigint('seq', { mode: 'number' }),
    number: text('number'),
    status: text('status', { enum: ['draft', 'sent', 'accepted', 'rejected'] })
      .notNull()
      .default('draft'),
    ...documentColumns(),
    issueDate: date('issue_date').notNull(),
    validUntil: date('valid_until').notNull(),
    reference: text('reference'),
    /**
     * Set once the quotation has become an invoice; it is locked from then on. The foreign key is in
     * guards.sql: deleting the draft invoice clears this column and reopens the quotation.
     */
    convertedInvoiceId: uuid('converted_invoice_id'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(
      sql`app.normalize_text(coalesce(number, '') || ' ' || coalesce(reference, '') || ' ' || coalesce(buyer ->> 'name', '') || ' ' || coalesce(buyer ->> 'nameEn', ''))`
    )
  },
  (t) => [
    unique('quotations_org_id_key').on(t.orgId, t.id),
    unique('quotations_number_key').on(t.orgId, t.seq),
    foreignKey({ columns: [t.orgId, t.customerId], foreignColumns: [customers.orgId, customers.id] }),
    index('quotations_org_created_idx').on(t.orgId, t.createdAt.desc()),
    index('quotations_customer_idx').on(t.orgId, t.customerId),
    index('quotations_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    check('quotations_status_check', sql`status in ('draft', 'sent', 'accepted', 'rejected')`),
    check('quotations_dates_check', sql`valid_until >= issue_date`),
    ...tenantPolicies('quotations', {
      read: can('quotations.read'),
      insert: can('quotations.write'),
      update: can('quotations.write'),
      delete: can('quotations.write')
    })
  ]
);

export const quotationLines = pgTable(
  'quotation_lines',
  {
    id: id(),
    orgId: orgId(),
    quotationId: uuid('quotation_id').notNull(),
    ...lineColumns()
  },
  (t) => [
    unique('quotation_lines_position_key').on(t.quotationId, t.position),
    foreignKey({ columns: [t.orgId, t.quotationId], foreignColumns: [quotations.orgId, quotations.id] }).onDelete('cascade'),
    foreignKey({ columns: [t.orgId, t.productId], foreignColumns: [products.orgId, products.id] }),
    foreignKey({ columns: [t.orgId, t.taxRateId], foreignColumns: [taxRates.orgId, taxRates.id] }),
    check('quotation_lines_check', sql`quantity > 0 and unit_price >= 0 and discount_percent between 0 and 100 and net >= 0`),
    ...tenantPolicies('quotation_lines', {
      read: can('quotations.read'),
      insert: can('quotations.write'),
      update: can('quotations.write'),
      delete: can('quotations.write')
    })
  ]
);
