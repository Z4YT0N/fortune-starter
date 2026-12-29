import 'server-only';
import { asc, eq } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import { dayFact, renderDocument, type Label, type PrintDocument } from '@/core/documents/print';
import { renderReceipt } from '@/core/documents/receipt';
import type { DocumentSource } from '@/core/documents/serve';
import { formatDateTime } from '@/lib/dates';
import { invoiceTaxes, payments } from './schema';
import { balanceOf } from './payments';
import { invoiceById, linesOf, sellerOf, type Invoice } from './service';

function titleOf(invoice: Invoice, registered: boolean): Label {
  if (invoice.kind === 'credit_note') return ['إشعار دائن', 'Credit note'];
  if (!registered) return ['فاتورة', 'Invoice'];
  return invoice.taxType === 'standard' ? ['فاتورة ضريبية', 'Tax invoice'] : ['فاتورة ضريبية مبسطة', 'Simplified tax invoice'];
}

export const invoiceDocument: DocumentSource = {
  permission: 'invoices.read',
  async render(tx: Tx, id, { org, settings, logo, inlineFonts, shared }) {
    const invoice = await invoiceById(tx, id);
    if (!invoice || (shared && invoice.status === 'draft')) return null;
    const [lines, taxes, balance, original] = [
      await linesOf(tx, id),
      await tx.select().from(invoiceTaxes).where(eq(invoiceTaxes.invoiceId, id)).orderBy(asc(invoiceTaxes.category)),
      await balanceOf(tx, id),
      invoice.originalInvoiceId ? await invoiceById(tx, invoice.originalInvoiceId) : null
    ];
    const seller = invoice.seller ?? sellerOf(org);
    const title = titleOf(invoice, Boolean(seller.vatNumber));
    const document: PrintDocument = {
      title,
      number: invoice.number,
      watermark: invoice.status === 'draft' ? ['مسودة', 'Draft'] : undefined,
      seller,
      buyer: invoice.buyer,
      buyerLabel: ['العميل', 'Customer'],
      facts: [
        ...(invoice.issuedAt ? [{ label: ['تاريخ الإصدار', 'Issued'] as Label, value: formatDateTime(invoice.issuedAt, org.timezone, true), ltr: true }] : []),
        ...dayFact(['تاريخ التوريد', 'Supply date'], invoice.supplyDate),
        ...dayFact(['تاريخ الاستحقاق', 'Due date'], invoice.dueDate),
        ...(original ? [{ label: ['رقم الفاتورة الأصلية', 'Original invoice'] as Label, value: original.number!, ltr: true }] : []),
        ...(original?.issueDate ? dayFact(['تاريخ الفاتورة الأصلية', 'Original date'], original.issueDate) : []),
        ...(invoice.creditReason ? [{ label: ['سبب الإشعار', 'Reason'] as Label, value: invoice.creditReason }] : []),
        ...(invoice.reference && !original ? [{ label: ['المرجع', 'Reference'] as Label, value: invoice.reference }] : [])
      ],
      lines,
      currency: invoice.currency,
      subtotal: invoice.subtotal,
      discountTotal: invoice.discountTotal,
      taxableTotal: invoice.taxableTotal,
      taxes,
      taxTotal: invoice.taxTotal,
      total: invoice.total,
      taxInBase: invoice.currency !== invoice.baseCurrency ? { amount: invoice.taxTotalBase, currency: invoice.baseCurrency } : undefined,
      paid: balance && balance.paid > 0 ? { amount: balance.paid, balance: Math.max(0, balance.balance) } : undefined,
      qr: invoice.qr,
      bank: invoice.bank,
      notes: invoice.notes,
      terms: invoice.terms,
      logo
    };
    return { html: await renderDocument(document, settings, { inlineFonts }), name: invoice.number ?? `${title[0]} - مسودة` };
  }
};

export const receiptDocument: DocumentSource = {
  permission: 'invoices.read',
  async render(tx, id, { org, settings, logo, inlineFonts }) {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, id));
    const invoice = payment && (await invoiceById(tx, payment.invoiceId));
    if (!payment || !invoice) return null;
    const html = await renderReceipt(
      {
        kind: payment.kind,
        number: payment.number!,
        paidOn: payment.paidOn,
        amount: payment.amount,
        currency: payment.currency,
        method: payment.method,
        reference: payment.reference,
        invoiceNumber: invoice.number!,
        seller: sellerOf(org),
        buyer: invoice.buyer,
        voided: Boolean(payment.voidedAt),
        logo
      },
      settings,
      { inlineFonts }
    );
    return { html, name: payment.number! };
  }
};
