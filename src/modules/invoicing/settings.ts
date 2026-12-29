import { z } from 'zod';
import { defineSettings } from '@/core/settings/settings';

export const invoicingSettings = defineSettings(
  'invoicing',
  z.object({
    /** Days from issue to due date when the invoice does not say otherwise. */
    paymentTermDays: z.number().int().min(0).max(365).default(30),
    terms: z.string().default(''),
    /** E-mails customers about overdue invoices. Off until the client asks for it. */
    overdueReminders: z.boolean().default(false),
    /** A reminder goes out this many days after the due date, then again at the same interval. */
    reminderEveryDays: z.number().int().min(1).max(90).default(7)
  })
);
export type InvoicingSettings = z.output<typeof invoicingSettings.schema>;
