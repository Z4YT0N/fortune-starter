import { documentInput } from '@/core/documents/input';
import { day, z } from '@/lib/validation';

export const quotationInput = documentInput
  .extend({ issueDate: day(), validUntil: day() })
  .refine((value) => value.validUntil >= value.issueDate, { path: ['validUntil'], message: 'before_issue' });
export type QuotationFormValues = z.input<typeof quotationInput>;

export const QUOTATION_STATES = ['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'] as const;
export type QuotationState = (typeof QUOTATION_STATES)[number];

/** Which step can follow which. The list of buttons and the server both use it. */
export const NEXT_STEPS = {
  draft: ['sent', 'accepted', 'rejected'],
  sent: ['accepted', 'rejected', 'draft'],
  accepted: ['draft'],
  rejected: ['draft']
} as const;
