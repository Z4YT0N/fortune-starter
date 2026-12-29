import { decimal, optionalText, text, z } from '@/lib/validation';

export const TAX_CATEGORIES = ['S', 'Z', 'E', 'O'] as const;

/** ZATCA reason codes for VAT that is not charged (XML implementation standard, section 11.2.4). */
export const TAX_REASONS: Record<'Z' | 'E' | 'O', string[]> = {
  Z: [
    'VATEX-SA-32',
    'VATEX-SA-33',
    'VATEX-SA-34-1',
    'VATEX-SA-34-2',
    'VATEX-SA-34-3',
    'VATEX-SA-34-4',
    'VATEX-SA-34-5',
    'VATEX-SA-35',
    'VATEX-SA-36',
    'VATEX-SA-EDU',
    'VATEX-SA-HEA',
    'VATEX-SA-MLTRY'
  ],
  E: ['VATEX-SA-29', 'VATEX-SA-29-7', 'VATEX-SA-30'],
  O: ['VATEX-SA-OOS']
};

export const taxRateInput = z
  .object({
    name: text(60),
    nameEn: optionalText(60),
    category: z.enum(TAX_CATEGORIES),
    rate: decimal({ scale: 2, max: 100 }),
    reasonCode: optionalText(20),
    reason: optionalText(200),
    reasonEn: optionalText(200)
  })
  .superRefine((value, ctx) => {
    if (value.category === 'S') return;
    if (Number(value.rate) !== 0) ctx.addIssue({ code: 'custom', path: ['rate'], message: 'must_be_zero' });
    if (!value.reasonCode) ctx.addIssue({ code: 'custom', path: ['reasonCode'], message: 'required' });
    if (!value.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required' });
  })
  .transform((value) => (value.category === 'S' ? { ...value, reasonCode: null, reason: null, reasonEn: null } : value));
