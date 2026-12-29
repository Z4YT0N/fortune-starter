import { optionalText, text, z } from '@/lib/validation';

export const organisationInput = z
  .object({
    name: text(120),
    nameEn: optionalText(120),
    vatNumber: optionalText(30),
    crNumber: optionalText(30),
    buildingNo: optionalText(20),
    street: optionalText(120),
    district: optionalText(120),
    city: optionalText(80),
    postalCode: optionalText(12),
    country: z.string().regex(/^[A-Z]{2}$/),
    phone: optionalText(30),
    email: optionalText(200),
    website: optionalText(200)
  })
  .superRefine((value, ctx) => {
    if (value.country === 'SA' && value.vatNumber && !/^3\d{13}3$/.test(value.vatNumber)) {
      ctx.addIssue({ code: 'custom', path: ['vatNumber'], message: 'vat_number' });
    }
  });
export type OrganisationFormValues = z.input<typeof organisationInput>;
