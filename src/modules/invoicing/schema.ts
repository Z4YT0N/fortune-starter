import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core';
import { createdAt, id, money, orgId, updatedAt } from '../../core/db/columns';
import { can, isSystem, tenantPolicies } from '../../core/db/rls';
import { documentColumns, lineColumns, type BankDetails, type Party } from '../../core/documents/columns';
import { taxRates } from '../../core/documents/schema';
import { organisations } from '../../core/organisations/schema';
import { products } from '../catalog/schema';
import { customers } from '../customers/schema';

/**
 * Invoices and credit notes. A draft can be edited and has no number. Issuing gives it a number, a time
 * and a QR code and freezes it: database triggers reject every later change (see guards.sql).
 */
export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    kind: text('kind', { enum: ['invoice', 'credit_note'] })
      .notNull()
      .default('invoice'),
    /** `standard` for businesses, `simplified` for individuals. */
    taxType: text('tax_type', { enum: ['standard', 'simplified'] }).notNull(),
    status: text('status', { enum: ['draft', 'issued'] })
      .notNull()
      .default('draft'),
    ...documentColumns(),

    // Set by the database when the document is issued.
    seq: bigint('seq', { mode: 'number' }),
    number: text('number'),
    /** Position in the single sequence of all issued tax documents. The hook for ZATCA phase two. */
    issueSeq: bigint('issue_seq', { mode: 'number' }),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    /** Issue day in the organisation's time zone. */
    issueDate: date('issue_date'),
    issuedBy: uuid('issued_by'),
    seller: jsonb('seller').$type<Party>(),
    /** Where to pay, as it was when the document was issued. */
    bank: jsonb('bank').$type<BankDetails>(),
    qr: text('qr'),

    supplyDate: date('supply_date'),
    dueDate: date('due_date'),
    baseCurrency: char('base_currency', { length: 3 }).notNull(),
    /** Base currency units for one unit of `currency`. 1 when they are the same. */
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 }).notNull().default('1'),
    /** VAT total in the base currency. Saudi law requires VAT in SAR on every invoice. */
    taxTotalBase: money('tax_total_base').notNull(),
    totalBase: money('total_base').notNull(),
    /** Free text: purchase order, quotation or contract number. */
    reference: text('reference'),

    originalInvoiceId: uuid('original_invoice_id'),
    creditReasonCode: text('credit_reason_code'),
    creditReason: text('credit_reason'),

    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchText: text('search_text').generatedAlwaysAs(
      sql`app.normalize_text(coalesce(number, '') || ' ' || coalesce(reference, '') || ' ' || coalesce(buyer ->> 'name', '') || ' ' || coalesce(buyer ->> 'nameEn', ''))`
    )
  },
  (t) => [
    unique('invoices_org_id_key').on(t.orgId, t.id),
    unique('invoices_number_key').on(t.orgId, t.kind, t.seq),
    unique('invoices_number_text_key').on(t.orgId, t.number),
    unique('invoices_issue_seq_key').on(t.orgId, t.issueSeq),
    foreignKey({ columns: [t.orgId, t.customerId], foreignColumns: [customers.orgId, customers.id] }),
    foreignKey({ columns: [t.orgId, t.originalInvoiceId], foreignColumns: [t.orgId, t.id] }),
    index('invoices_org_created_idx').on(t.orgId, t.createdAt.desc()),
    index('invoices_org_issue_date_idx').on(t.orgId, t.issueDate),
    index('invoices_customer_idx').on(t.orgId, t.customerId),
    index('invoices_original_idx').on(t.orgId, t.originalInvoiceId),
    index('invoices_search_idx').using('gin', sql`search_text gin_trgm_ops`),
    check('invoices_kind_check', sql`kind in ('invoice', 'credit_note') and tax_type in ('standard', 'simplified') and status in ('draft', 'issued')`),
    check('invoices_credit_check', sql`(kind = 'credit_note') = (original_invoice_id is not null)`),
    check('invoices_amounts_check', sql`subtotal >= 0 and discount_total >= 0 and discount_total <= subtotal and tax_total >= 0 and total < 9007199254740991`),
    // A rate of exactly 1 between two currencies is a rate nobody entered.
    check('invoices_rate_check', sql`exchange_rate > 0 and (currency = base_currency) = (exchange_rate = 1)`),
    ...tenantPolicies('invoices', {
      read: can('invoices.read'),
      insert: can('invoices.write'),
      // Issuing needs `invoices.issue` as well; the trigger in guards.sql checks it.
      update: can('invoices.write'),
      delete: can('invoices.write')
    })
  ]
);

export const invoiceLines = pgTable(
  'invoice_lines',
  {
    id: id(),
    orgId: orgId(),
    invoiceId: uuid('invoice_id').notNull(),
    ...lineColumns(),
    /** On a credit note: the invoice line being credited. */
    originalLineId: uuid('original_line_id')
  },
  (t) => [
    unique('invoice_lines_position_key').on(t.invoiceId, t.position),
    foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id] }).onDelete('cascade'),
    foreignKey({ columns: [t.orgId, t.productId], foreignColumns: [products.orgId, products.id] }),
    foreignKey({ columns: [t.orgId, t.taxRateId], foreignColumns: [taxRates.orgId, taxRates.id] }),
    index('invoice_lines_product_idx').on(t.orgId, t.productId),
    check('invoice_lines_check', sql`quantity > 0 and unit_price >= 0 and discount_percent between 0 and 100 and net >= 0`),
    ...tenantPolicies('invoice_lines', {
      read: can('invoices.read'),
      insert: can('invoices.write'),
      update: can('invoices.write'),
      delete: can('invoices.write')
    })
  ]
);

/** VAT per category and rate: the figures the document's VAT total is made of. */
export const invoiceTaxes = pgTable(
  'invoice_taxes',
  {
    orgId: orgId(),
    invoiceId: uuid('invoice_id').notNull(),
    category: text('category', { enum: ['S', 'Z', 'E', 'O'] }).notNull(),
    rate: numeric('rate', { precision: 5, scale: 2 }).notNull(),
    reasonCode: text('reason_code').notNull().default(''),
    reason: text('reason'),
    /** Line nets of the group less its share of the document discount. */
    taxable: money('taxable').notNull(),
    tax: money('tax').notNull(),
    taxableBase: money('taxable_base').notNull(),
    taxBase: money('tax_base').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.invoiceId, t.category, t.rate, t.reasonCode] }),
    foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id] }).onDelete('cascade'),
    ...tenantPolicies('invoice_taxes', {
      read: can('invoices.read'),
      insert: can('invoices.write'),
      update: can('invoices.write'),
      delete: can('invoices.write')
    })
  ]
);

/**
 * Money received from, or returned to, the customer. Never edited: a mistake is voided and recorded
 * again. Readable with `invoices.read`, because every balance is calculated from these rows.
 */
export const payments = pgTable(
  'payments',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    invoiceId: uuid('invoice_id').notNull(),
    kind: text('kind', { enum: ['payment', 'refund'] })
      .notNull()
      .default('payment'),
    /** Always positive. `kind` gives the direction. */
    amount: money('amount').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    method: text('method', { enum: ['cash', 'bank_transfer', 'card', 'cheque', 'online'] }).notNull(),
    paidOn: date('paid_on').notNull(),
    reference: text('reference'),
    note: text('note'),
    /** Receipt number, given by the database. */
    seq: bigint('seq', { mode: 'number' }),
    number: text('number'),
    /** Set for online payments. The pair is unique, so a repeated webhook is recorded once. */
    gateway: text('gateway'),
    gatewayRef: text('gateway_ref'),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason'),
    createdBy: uuid('created_by'),
    createdAt: createdAt()
  },
  (t) => [
    unique('payments_number_key').on(t.orgId, t.seq),
    unique('payments_gateway_key').on(t.orgId, t.gateway, t.gatewayRef),
    foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id] }),
    index('payments_invoice_idx').on(t.orgId, t.invoiceId),
    index('payments_date_idx').on(t.orgId, t.paidOn),
    check('payments_amount_check', sql`amount > 0`),
    // The limits in guards.sql treat these two differently. A third kind would pass both.
    check('payments_kind_check', sql`kind in ('payment', 'refund')`),
    ...tenantPolicies('payments', {
      read: can('invoices.read'),
      insert: can('payments.record'),
      update: can('payments.void')
    })
  ]
);

/** A payment page opened with an online gateway for one invoice. */
export const paymentLinks = pgTable(
  'payment_links',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    invoiceId: uuid('invoice_id').notNull(),
    gateway: text('gateway').notNull(),
    /** Both are known once the gateway has answered. */
    gatewayRef: text('gateway_ref'),
    url: text('url'),
    amount: money('amount').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: text('status', { enum: ['creating', 'open', 'paid', 'closed'] })
      .notNull()
      .default('creating'),
    createdBy: uuid('created_by'),
    createdAt: createdAt()
  },
  (t) => [
    unique('payment_links_ref_key').on(t.gateway, t.gatewayRef),
    // Two people who ask at once get the same page. Two pages could both be paid.
    uniqueIndex('payment_links_one_open')
      .on(t.orgId, t.invoiceId, t.gateway, t.amount)
      .where(sql`status in ('creating', 'open')`),
    check('payment_links_ref_check', sql`status in ('creating', 'closed') or (gateway_ref is not null and url is not null)`),
    foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id] }),
    index('payment_links_invoice_idx').on(t.orgId, t.invoiceId),
    ...tenantPolicies('payment_links', {
      read: can('invoices.read'),
      insert: can('payments.record'),
      update: can('payments.record')
    })
  ]
);

/**
 * Every payment a gateway reported, whether it could be recorded or not. Without `paymentId` the money arrived but did
 * not fit the invoice: a person returns it or records it, and marks it here as handled.
 */
export const gatewayReceipts = pgTable(
  'gateway_receipts',
  {
    id: id(),
    orgId: orgId().references(() => organisations.id),
    invoiceId: uuid('invoice_id').notNull(),
    linkId: uuid('link_id').notNull(),
    gateway: text('gateway').notNull(),
    gatewayRef: text('gateway_ref').notNull(),
    amount: money('amount').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    paymentId: uuid('payment_id'),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    handledBy: uuid('handled_by'),
    createdAt: createdAt()
  },
  (t) => [
    unique('gateway_receipts_ref_key').on(t.orgId, t.gateway, t.gatewayRef),
    foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id] }),
    index('gateway_receipts_invoice_idx').on(t.orgId, t.invoiceId),
    ...tenantPolicies('gateway_receipts', { read: can('invoices.read'), insert: isSystem, update: can('payments.record') })
  ]
);

/**
 * Settlement of every issued invoice, always calculated, never stored. `security_invoker` makes the view
 * obey the reader's own row-level security.
 */
export const invoiceBalances = pgView('invoice_balances', {
  invoiceId: uuid('invoice_id').notNull(),
  orgId: uuid('org_id').notNull(),
  /** Payments less refunds. */
  paid: money('paid').notNull(),
  credited: money('credited').notNull(),
  /** total - credited - paid. Negative when the customer is owed money. */
  balance: money('balance').notNull(),
  paymentStatus: text('payment_status', { enum: ['unpaid', 'partial', 'paid', 'overpaid', 'credited'] }).notNull()
}).with({ securityInvoker: true }).as(sql`
    select i.id as invoice_id, i.org_id, p.paid, c.credited, i.total - c.credited - p.paid as balance,
      case
        when i.total - c.credited - p.paid < 0 then 'overpaid'
        when c.credited = i.total and p.paid = 0 and i.total > 0 then 'credited'
        when i.total - c.credited - p.paid = 0 then 'paid'
        when p.paid > 0 then 'partial'
        else 'unpaid'
      end as payment_status
    from invoices i
    cross join lateral (
      select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0)::bigint as paid
      from payments where org_id = i.org_id and invoice_id = i.id and voided_at is null
    ) p
    cross join lateral (
      select coalesce(sum(total), 0)::bigint as credited
      from invoices n where n.org_id = i.org_id and n.original_invoice_id = i.id and n.status = 'issued'
    ) c
    where i.kind = 'invoice' and i.status = 'issued'
  `);
