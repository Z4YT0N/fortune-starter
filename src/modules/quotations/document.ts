import 'server-only';
import { dayFact, renderDocument, type Label } from '@/core/documents/print';
import type { DocumentSource } from '@/core/documents/serve';
import { calculateDocument } from '@/lib/money';
import { sellerOf } from '../invoicing/service';
import { quotationById, quotationLinesOf } from './service';

export const quotationDocument: DocumentSource = {
  permission: 'quotations.read',
  async render(tx, id, { org, settings, logo, inlineFonts, shared }) {
    const quotation = await quotationById(tx, id);
    if (!quotation || (shared && quotation.status === 'draft')) return null;
    const lines = await quotationLinesOf(tx, id);
    const { taxes } = calculateDocument({ ...quotation, lines });
    const html = await renderDocument(
      {
        ...quotation,
        title: ['عرض سعر', 'Quotation'],
        seller: sellerOf(org),
        buyerLabel: ['مقدم إلى', 'Prepared for'],
        facts: [
          ...dayFact(['التاريخ', 'Date'], quotation.issueDate),
          ...dayFact(['صالح حتى', 'Valid until'], quotation.validUntil),
          ...(quotation.reference ? [{ label: ['المرجع', 'Reference'] as Label, value: quotation.reference }] : [])
        ],
        lines,
        taxes,
        qr: null,
        signatures: [
          ['اعتماد العميل', 'Customer approval'],
          ['التوقيع والختم', 'Signature and stamp']
        ],
        logo
      },
      settings,
      { inlineFonts }
    );
    return { html, name: quotation.number! };
  }
};
