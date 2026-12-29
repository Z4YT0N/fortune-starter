import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { ratesUsedBy } from '@/core/documents/pricing';
import { documentSettings } from '@/core/documents/settings';
import { listTaxRates } from '@/core/documents/tax-rates';
import { readSettings } from '@/core/settings/settings';
import { trimDecimal } from '@/lib/money';
import { isId } from '@/lib/validation';
import { InvoiceForm } from '@/modules/invoicing/components/invoice-form';
import { leftToCredit } from '@/modules/invoicing/credit';
import { lineValues } from '@/modules/invoicing/form-values';
import type { InvoiceFormValues } from '@/modules/invoicing/input';
import { invoiceById, linesOf } from '@/modules/invoicing/service';

export default definePage({ permission: 'invoices.write' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const t = await getTranslations('invoicing');
  const { invoice, lines, taxRates, original, left, charged, print } = await withOrg(ctx, async (tx) => {
    const row = await invoiceById(tx, params.id);
    return {
      invoice: row,
      lines: await linesOf(tx, params.id),
      taxRates: await listTaxRates(tx, { archived: true }),
      original: row?.originalInvoiceId ? await invoiceById(tx, row.originalInvoiceId) : null,
      left: row?.originalInvoiceId ? await leftToCredit(tx, row.originalInvoiceId) : undefined,
      // A credit note is calculated with the VAT of its invoice, not with today's rates.
      charged: ratesUsedBy(row?.originalInvoiceId ? await linesOf(tx, row.originalInvoiceId) : []),
      print: await readSettings(tx, ctx.org.id, documentSettings)
    };
  });
  if (!invoice) notFound();
  if (invoice.status !== 'draft') redirect(`/invoices/${invoice.id}`);
  const used = new Set(lines.map((line) => line.taxRateId));
  return (
    <>
      <PageHeader title={t(original ? 'editCredit' : 'editDraft')} back={{ href: `/invoices/${invoice.id}`, label: t('draft') }} />
      <InvoiceForm
        id={invoice.id}
        version={invoice.updatedAt.toISOString()}
        corrects={original?.number ?? undefined}
        left={left}
        values={{
          customerId: invoice.customerId,
          currency: invoice.currency,
          exchangeRate: trimDecimal(invoice.exchangeRate),
          discountType: invoice.discountType,
          discountValue: trimDecimal(invoice.discountValue),
          reference: invoice.reference ?? '',
          notes: invoice.notes ?? '',
          terms: invoice.terms ?? '',
          supplyDate: invoice.supplyDate,
          dueDate: invoice.dueDate,
          creditReasonCode: invoice.creditReasonCode as InvoiceFormValues['creditReasonCode'],
          creditReason: invoice.creditReason ?? '',
          lines: lineValues(lines)
        }}
        customer={{ id: invoice.customerId, name: invoice.buyer.name, nameEn: invoice.buyer.nameEn }}
        taxRates={taxRates.filter((rate) => !rate.archivedAt || used.has(rate.id)).map((rate) => ({ ...rate, ...charged.get(rate.id) }))}
        baseCurrency={ctx.org.baseCurrency}
        bilingual={print.language === 'bilingual'}
        canCreateCustomer={ctx.can('customers.write')}
      />
    </>
  );
});
