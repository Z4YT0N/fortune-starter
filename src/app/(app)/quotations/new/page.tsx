import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { documentSettings } from '@/core/documents/settings';
import { listTaxRates } from '@/core/documents/tax-rates';
import { readSettings } from '@/core/settings/settings';
import { addDays, todayIn } from '@/lib/dates';
import { isId } from '@/lib/validation';
import { customerById } from '@/modules/customers/queries';
import { newDocumentValues } from '@/modules/invoicing/form-values';
import { QuotationForm } from '@/modules/quotations/components/quotation-form';
import { quotationSettings } from '@/modules/quotations/settings';

export default definePage({ permission: 'quotations.write' }, async ({ ctx, search }) => {
  const t = await getTranslations('quotations');
  const chosen = typeof search.customer === 'string' && isId(search.customer) ? search.customer : null;
  const { customer, taxRates, settings, print } = await withOrg(ctx, async (tx) => ({
    customer: chosen ? await customerById(tx, chosen) : null,
    taxRates: await listTaxRates(tx),
    settings: await readSettings(tx, ctx.org.id, quotationSettings),
    print: await readSettings(tx, ctx.org.id, documentSettings)
  }));
  const today = todayIn(ctx.org.timezone);
  return (
    <>
      <PageHeader title={t('new')} back={{ href: '/quotations', label: t('title') }} />
      <QuotationForm
        values={{
          ...newDocumentValues(ctx.org.baseCurrency, taxRates, ctx.locale),
          customerId: customer?.id ?? '',
          terms: settings.terms,
          issueDate: today,
          validUntil: addDays(today, settings.validityDays)
        }}
        customer={customer}
        taxRates={taxRates}
        baseCurrency={ctx.org.baseCurrency}
        bilingual={print.language === 'bilingual'}
        canCreateCustomer={ctx.can('customers.write')}
      />
    </>
  );
});
