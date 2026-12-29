import { documentInput } from '@/core/documents/input';
import { day, decimal, id, optionalDay, optionalText, z } from '@/lib/validation';

export const invoiceInput = documentInput.extend({
  supplyDate: optionalDay(),
  dueDate: optionalDay(),
  /** Base currency units for one unit of the invoice currency. */
  exchangeRate: decimal({ scale: 8, positive: true, max: 1_000_000 }),
  /** Credit notes only. */
  creditReasonCode: z
    .enum(['cancelled', 'terms_changed', 'value_adjusted', 'returned', 'details_changed'])
    .nullish()
    .transform((value) => value ?? null),
  creditReason: optionalText(300)
});
export type InvoiceFormValues = z.input<typeof invoiceInput>;

/** The reasons ZATCA accepts for a credit note (data dictionary, KSA-10). */
export const CREDIT_REASONS = ['cancelled', 'terms_changed', 'value_adjusted', 'returned', 'details_changed'] as const;

export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'card', 'cheque'] as const;

export const paymentInput = z.object({
  invoiceId: id(),
  kind: z.enum(['payment', 'refund']),
  /** Currency units as typed: "1150.00". */
  amount: decimal({ scale: 3, positive: true }),
  method: z.enum(PAYMENT_METHODS),
  paidOn: day(),
  reference: optionalText(100),
  note: optionalText(500)
});
export type PaymentFormValues = z.input<typeof paymentInput>;
