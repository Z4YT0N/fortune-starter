import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { listTaxRates } from '@/core/documents/tax-rates';
import { ProductForm } from '@/modules/catalog/components/product-form';

export default definePage({ permission: 'products.write' }, async ({ ctx }) => {
  const [t, taxRates] = await Promise.all([getTranslations('catalog'), withOrg(ctx, (tx) => listTaxRates(tx))]);
  return (
    <>
      <PageHeader title={t('newTitle')} back={{ href: '/products', label: t('title') }} />
      <ProductForm taxRates={taxRates} currency={ctx.org.baseCurrency} />
    </>
  );
});
