import type { DocumentInputValues } from '@/core/documents/input';
import type { TaxRate } from '@/core/documents/tax-rates';
import { trimDecimal } from '@/lib/money';
import type { InvoiceFormValues } from './input';

/** Starting values of an empty document. */
export const newDocumentValues = (currency: string, taxRates: TaxRate[], locale: string): DocumentInputValues => ({
  customerId: '',
  currency,
  discountType: 'percent',
  discountValue: '0',
  reference: '',
  notes: '',
  terms: '',
  lines: [
    {
      productId: null,
      name: '',
      nameEn: '',
      description: '',
      quantity: '1',
      unit: locale === 'ar' ? 'قطعة' : 'Piece',
      unitPrice: '',
      discountPercent: '0',
      taxRateId: taxRates[0]?.id ?? ''
    }
  ]
});

export const newInvoiceValues = (currency: string, taxRates: TaxRate[], locale: string): InvoiceFormValues => ({
  ...newDocumentValues(currency, taxRates, locale),
  supplyDate: null,
  dueDate: null,
  exchangeRate: '1',
  creditReasonCode: null,
  creditReason: ''
});

type StoredLine = {
  productId: string | null;
  name: string;
  nameEn: string | null;
  description: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  taxRateId: string;
};

/** Stored lines as they are typed: "2.5000" becomes "2.5". */
export const lineValues = (lines: StoredLine[]): DocumentInputValues['lines'] =>
  lines.map((line) => ({
    productId: line.productId,
    name: line.name,
    nameEn: line.nameEn ?? '',
    description: line.description ?? '',
    quantity: trimDecimal(line.quantity),
    unit: line.unit,
    unitPrice: trimDecimal(line.unitPrice),
    discountPercent: trimDecimal(line.discountPercent),
    taxRateId: line.taxRateId
  }));
