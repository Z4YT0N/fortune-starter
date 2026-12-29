import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { documentSettings } from '@/core/documents/settings';
import { listTaxRates } from '@/core/documents/tax-rates';
import { readSettings } from '@/core/settings/settings';
import { trimDecimal } from '@/lib/money';
import { isId } from '@/lib/validation';
import { lineValues } from '@/modules/invoicing/form-values';
import { QuotationForm } from '@/modules/quotations/components/quotation-form';
import { quotationById, quotationLinesOf } from '@/modules/quotations/service';

export default definePage({ permission: 'quotations.write' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const t = await getTranslations('quotations');
  const { quotation, lines, taxRates, print } = await withOrg(ctx, async (tx) => ({
    quotation: await quotationById(tx, params.id),
    lines: await quotationLinesOf(tx, params.id),
    taxRates: await listTaxRates(tx, { archived: true }),
    print: await readSettings(tx, ctx.org.id, documentSettings)
  }));
  if (!quotation) notFound();
  if (quotation.convertedInvoiceId || (quotation.status !== 'draft' && quotation.status !== 'sent')) redirect(`/quotations/${quotation.id}`);
  const used = new Set(lines.map((line) => line.taxRateId));
  return (
    <>
      <PageHeader title={t('edit')} back={{ href: `/quotations/${quotation.id}`, label: quotation.number ?? t('title') }} />
      <QuotationForm
        id={quotation.id}
        version={quotation.updatedAt.toISOString()}
        values={{
          customerId: quotation.customerId,
          currency: quotation.currency,
          discountType: quotation.discountType,
          discountValue: trimDecimal(quotation.discountValue),
          reference: quotation.reference ?? '',
          notes: quotation.notes ?? '',
          terms: quotation.terms ?? '',
          issueDate: quotation.issueDate,
          validUntil: quotation.validUntil,
          lines: lineValues(lines)
        }}
        customer={{ id: quotation.customerId, name: quotation.buyer.name, nameEn: quotation.buyer.nameEn }}
        taxRates={taxRates.filter((rate) => !rate.archivedAt || used.has(rate.id))}
        baseCurrency={ctx.org.baseCurrency}
        bilingual={print.language === 'bilingual'}
        canCreateCustomer={ctx.can('customers.write')}
      />
    </>
  );
});
