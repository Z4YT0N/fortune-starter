import { z } from 'zod';
import { defineSettings } from '../settings/settings';

/** Documents one organisation sends to its customers in an hour: enough for work, too few for a flood. */
export const SENDING = { name: 'send', max: 300, seconds: 3600 };

/** Printed on every document. */
export const documentSettings = defineSettings(
  'documents',
  z.object({
    /** Arabic is required by law on tax invoices, so English is only ever added to it. */
    language: z.enum(['ar', 'bilingual']).default('ar'),
    bankName: z.string().default(''),
    accountName: z.string().default(''),
    iban: z.string().default(''),
    footer: z.string().default('')
  })
);
export type DocumentSettings = z.output<typeof documentSettings.schema>;
