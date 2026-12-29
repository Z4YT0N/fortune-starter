import { z, optionalEmail, optionalPhone, optionalText, text } from '@/lib/validation';

/**
 * ZATCA "other buyer ID" schemes, in the order of priority of rule BR-KSA-14. Needed for a business
 * without a VAT number.
 */
export const ID_SCHEMES = ['CRN', 'NAT', 'IQA', 'TIN', 'MOM', 'MLS', '700', 'SAG', 'GCC', 'PAS', 'OTH'] as const;

/** Shared by the form and the server action. */
export const customerInput = z
  .object({
    type: z.enum(['business', 'individual']),
    name: text(200),
    nameEn: optionalText(200),
    email: optionalEmail(),
    phone: optionalPhone(),
    vatNumber: optionalText(30),
    idScheme: z
      .enum(ID_SCHEMES)
      .nullish()
      .transform((value) => value ?? null),
    idNumber: optionalText(40),
    buildingNo: optionalText(20),
    street: optionalText(120),
    district: optionalText(120),
    city: optionalText(80),
    postalCode: optionalText(12),
    country: z.string().regex(/^[A-Z]{2}$/),
    notes: optionalText(2000)
  })
  .superRefine((value, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (value.country === 'SA') {
      if (value.vatNumber && !/^3\d{13}3$/.test(value.vatNumber)) fail('vatNumber', 'vat_number');
      if (value.buildingNo && !/^\d{4}$/.test(value.buildingNo)) fail('buildingNo', 'building_no');
      if (value.postalCode && !/^\d{5}$/.test(value.postalCode)) fail('postalCode', 'postal_code');
    }
    if (value.idNumber && !value.idScheme) fail('idScheme', 'required');
  })
  .transform((value) => ({ ...value, idScheme: value.idNumber ? value.idScheme : null }));

export type CustomerInput = z.output<typeof customerInput>;
