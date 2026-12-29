import { sql } from 'drizzle-orm';
import { char, check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, orgId, updatedAt } from '../../core/db/columns';
import { can, tenantPolicies } from '../../core/db/rls';
import { organisations } from '../../core/organisations/schema';

export const customers = pgTable(
  'customers',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    /** Businesses receive standard tax invoices, individuals simplified ones. */
    type: text('type', { enum: ['business', 'individual'] }).notNull(),
    name: text('name').notNull(),
    nameEn: text('name_en'),
    email: text('email'),
    phone: text('phone'),
    vatNumber: text('vat_number'),
    /** ZATCA "other buyer ID": scheme code (CRN, NAT, IQA, ...) and value. */
    idScheme: text('id_scheme'),
    idNumber: text('id_number'),
    buildingNo: text('building_no'),
    street: text('street'),
    district: text('district'),
    city: text('city'),
    postalCode: text('postal_code'),
    country: char('country', { length: 2 }).notNull().default('SA'),
    notes: text('notes'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(
      sql`app.normalize_text(name || ' ' || coalesce(name_en, '') || ' ' || coalesce(phone, '') || ' ' || coalesce(email, '') || ' ' || coalesce(vat_number, '') || ' ' || coalesce(id_number, ''))`
    )
  },
  (t) => [
    unique('customers_org_id_key').on(t.orgId, t.id),
    index('customers_org_created_idx').on(t.orgId, t.createdAt.desc()),
    index('customers_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    check('customers_type_check', sql`type in ('business', 'individual')`),
    ...tenantPolicies('customers', {
      read: can('customers.read'),
      insert: can('customers.write'),
      update: can('customers.write')
    })
  ]
);
