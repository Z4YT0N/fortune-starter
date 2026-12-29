import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { documentSettings } from '@/core/documents/settings';
import { listTaxRates } from '@/core/documents/tax-rates';
import { readSettings } from '@/core/settings/settings';
import { isId } from '@/lib/validation';
import { customerById } from '@/modules/customers/queries';
import { InvoiceForm } from '@/modules/invoicing/components/invoice-form';
import { newInvoiceValues } from '@/modules/invoicing/form-values';
import { invoicingSettings } from '@/modules/invoicing/settings';

export default definePage({ permission: 'invoices.write' }, async ({ ctx, search }) => {
  const t = await getTranslations('invoicing');
  const chosen = typeof search.customer === 'string' && isId(search.customer) ? search.customer : null;
  const { customer, taxRates, settings, print } = await withOrg(ctx, async (tx) => ({
    customer: chosen ? await customerById(tx, chosen) : null,
    taxRates: await listTaxRates(tx),
    settings: await readSettings(tx, ctx.org.id, invoicingSettings),
    print: await readSettings(tx, ctx.org.id, documentSettings)
  }));
  return (
    <>
      <PageHeader title={t('new')} back={{ href: '/invoices', label: t('title') }} />
      <InvoiceForm
        values={{ ...newInvoiceValues(ctx.org.baseCurrency, taxRates, ctx.locale), customerId: customer?.id ?? '', terms: settings.terms }}
        customer={customer}
        taxRates={taxRates}
        baseCurrency={ctx.org.baseCurrency}
        bilingual={print.language === 'bilingual'}
        canCreateCustomer={ctx.can('customers.write')}
      />
    </>
  );
});
