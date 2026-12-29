import { decimal, id, optionalText, text, z } from '@/lib/validation';

export const productInput = z.object({
  kind: z.enum(['product', 'service']),
  name: text(200),
  nameEn: optionalText(200),
  sku: optionalText(60),
  description: optionalText(1000),
  unit: text(30),
  unitPrice: decimal(),
  taxRateId: id()
});
