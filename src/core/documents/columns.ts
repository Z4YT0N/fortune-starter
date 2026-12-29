import { char, integer, jsonb, numeric, text, uuid } from 'drizzle-orm/pg-core';
import { money } from '../db/columns';

/** Who issued or received a document, frozen on the document itself. */
export type Party = {
  name: string;
  nameEn?: string | null;
  vatNumber?: string | null;
  idScheme?: string | null;
  idNumber?: string | null;
  buildingNo?: string | null;
  street?: string | null;
  district?: string | null;
  city?: string | null;
  postalCode?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
};

export type BankDetails = { bankName: string; accountName: string; iban: string };

/** Columns shared by every priced document: quotations, invoices, credit notes. Amounts in minor units. */
export const documentColumns = () => ({
  customerId: uuid('customer_id').notNull(),
  buyer: jsonb('buyer').$type<Party>().notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  discountType: text('discount_type', { enum: ['percent', 'amount'] })
    .notNull()
    .default('percent'),
  /** Percent or amount in currency units, as typed. */
  discountValue: numeric('discount_value', { precision: 18, scale: 4 }).notNull().default('0'),
  /** Sum of line nets. */
  subtotal: money('subtotal').notNull(),
  discountTotal: money('discount_total').notNull(),
  /** subtotal - discountTotal */
  taxableTotal: money('taxable_total').notNull(),
  taxTotal: money('tax_total').notNull(),
  total: money('total').notNull(),
  notes: text('notes'),
  terms: text('terms')
});

/** Columns shared by the lines of every priced document. */
export const lineColumns = () => ({
  position: integer('position').notNull(),
  productId: uuid('product_id'),
  name: text('name').notNull(),
  nameEn: text('name_en'),
  description: text('description'),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  unit: text('unit').notNull(),
  unitPrice: numeric('unit_price', { precision: 18, scale: 4 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  discountAmount: money('discount_amount').notNull(),
  /** round(quantity x unit price) - discountAmount */
  net: money('net').notNull(),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull(),
  taxCategory: text('tax_category', { enum: ['S', 'Z', 'E', 'O'] }).notNull(),
  taxReasonCode: text('tax_reason_code'),
  taxReason: text('tax_reason'),
  /** For display on the line. The document's VAT comes from the tax groups, not from this column. */
  taxAmount: money('tax_amount').notNull(),
  taxRateId: uuid('tax_rate_id').notNull()
});
