import { z } from 'zod';
import { defineSettings } from '@/core/settings/settings';

export const quotationSettings = defineSettings(
  'quotations',
  z.object({
    validityDays: z.number().int().min(1).max(365).default(15),
    terms: z.string().default('')
  })
);
export type QuotationSettings = z.output<typeof quotationSettings.schema>;
