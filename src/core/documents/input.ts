import { day, decimal, id, optionalDay, optionalText, text, z } from '@/lib/validation';

/** One line as it is typed. The server looks up the VAT rate itself; the browser only names it. */
export const lineInput = z.object({
  productId: id()
    .nullish()
    .transform((value) => value ?? null),
  name: text(300),
  nameEn: optionalText(300),
  description: optionalText(1000),
  quantity: decimal({ positive: true }),
  unit: text(30),
  unitPrice: decimal(),
  discountPercent: decimal({ scale: 2, max: 100 }),
  taxRateId: id()
});

/** Fields every priced document shares. Quotations and invoices extend it with their own dates. */
export const documentInput = z.object({
  customerId: id(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  discountType: z.enum(['percent', 'amount']),
  discountValue: decimal(),
  reference: optionalText(100),
  notes: optionalText(2000),
  terms: optionalText(4000),
  lines: z.array(lineInput).min(1, 'lines_required').max(300)
});

export type DocumentInputValues = z.input<typeof documentInput>;
export type LineInputValues = z.input<typeof lineInput>;
export { day, optionalDay };
