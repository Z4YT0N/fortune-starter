import { describe, expect, it } from 'vitest';
import { isSaudiVatNumber, zatcaQr } from '@/core/documents/zatca-qr';

const sample = {
  sellerName: 'Bobs Records',
  vatNumber: '310122393500003',
  issuedAt: new Date('2022-04-25T15:30:00Z'),
  total: '1000.00',
  vatTotal: '150.00'
};

function decode(value: string) {
  const bytes = Buffer.from(value, 'base64');
  const fields: string[] = [];
  for (let at = 0; at < bytes.length; ) {
    expect(bytes[at]).toBe(fields.length + 1);
    const length = bytes[at + 1];
    fields.push(bytes.subarray(at + 2, at + 2 + length).toString('utf8'));
    at += 2 + length;
  }
  return fields;
}

describe('ZATCA phase one QR', () => {
  it('matches the examples published by ZATCA (QR code creation guide, pages 6-10)', () => {
    expect(zatcaQr(sample)).toBe(
      'AQxCb2JzIFJlY29yZHMCDzMxMDEyMjM5MzUwMDAwMwMUMjAyMi0wNC0yNVQxNTozMDowMFoEBzEwMDAuMDAFBjE1MC4wMA=='
    );
    expect(
      zatcaQr({ ...sample, sellerName: 'Bobs Basement Records', vatNumber: '100025906700003', total: '2100100.99', vatTotal: '315015.15' })
    ).toBe(
      'ARVCb2JzIEJhc2VtZW50IFJlY29yZHMCDzEwMDAyNTkwNjcwMDAwMwMUMjAyMi0wNC0yNVQxNTozMDowMFoECjIxMDAxMDAuOTkFCTMxNTAxNS4xNQ=='
    );
  });

  it('counts Arabic in bytes', () => {
    const name = 'شركة النخيل للتجارة';
    expect(decode(zatcaQr({ ...sample, sellerName: name }))).toEqual([name, sample.vatNumber, '2022-04-25T15:30:00Z', '1000.00', '150.00']);
  });

  it('writes a length above 127 as one plain byte, and refuses what does not fit', () => {
    const name = 'ش'.repeat(100); // 200 bytes
    expect(decode(zatcaQr({ ...sample, sellerName: name }))[0]).toBe(name);
    expect(() => zatcaQr({ ...sample, sellerName: 'ش'.repeat(128) })).toThrow('qr_value_too_long');
  });
});

it('checks the shape of a Saudi VAT number', () => {
  expect(isSaudiVatNumber('310122393500003')).toBe(true);
  for (const bad of ['100025906700003', '31012239350000', '310122393500004', '٣١٠١٢٢٣٩٣٥٠٠٠٠٣']) expect(isSaudiVatNumber(bad)).toBe(false);
});
