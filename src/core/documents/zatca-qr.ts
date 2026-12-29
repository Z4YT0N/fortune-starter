/**
 * QR content for ZATCA phase one ("generation phase"), tags 1 to 5.
 * Source: ZATCA, Security Features Implementation Standards v1.2 (19 May 2023), section 4.1.
 * Tag and length are one unsigned byte each; the length counts UTF-8 bytes; the whole is Base64 of at
 * most 700 characters. The encoder is tested against the examples ZATCA publishes in its QR guide.
 */
export type ZatcaQrInput = {
  sellerName: string;
  vatNumber: string;
  /** Issue time. Written in UTC with a Z, whole seconds. */
  issuedAt: Date;
  /** Total with VAT, as a plain decimal: "1000.00". */
  total: string;
  vatTotal: string;
};

export function zatcaQr(input: ZatcaQrInput): string {
  const values = [
    input.sellerName,
    input.vatNumber,
    input.issuedAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    input.total,
    input.vatTotal
  ];
  const parts = values.map((value, index) => {
    const bytes = Buffer.from(value, 'utf8');
    // The standard gives no way to write a longer value. Cutting a legal name silently would be worse.
    if (bytes.length > 255) throw new RangeError('qr_value_too_long');
    return Buffer.concat([Buffer.from([index + 1, bytes.length]), bytes]);
  });
  const encoded = Buffer.concat(parts).toString('base64');
  if (encoded.length > 700) throw new RangeError('qr_value_too_long');
  return encoded;
}

/** Saudi VAT registration number: 15 digits, first and last are 3 (ZATCA rules BR-KSA-40 and 44). */
export const isSaudiVatNumber = (value: string) => /^3\d{13}3$/.test(value);
