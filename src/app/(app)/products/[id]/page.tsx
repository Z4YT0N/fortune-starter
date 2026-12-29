import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { listTaxRates } from '@/core/documents/tax-rates';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { ProductForm } from '@/modules/catalog/components/product-form';
import { ArchiveProducts } from '@/modules/catalog/components/products-table';
import { productById } from '@/modules/catalog/queries';

export default definePage({ permission: 'products.write' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const t = await getTranslations('catalog');
  const [product, taxRates] = await withOrg(ctx, async (tx) => [await productById(tx, params.id), await listTaxRates(tx, { archived: true })] as const);
  if (!product) notFound();
  return (
    <>
      <PageHeader title={<Name>{localName(product, ctx.locale)}</Name>} back={{ href: '/products', label: t('title') }}>
        <ArchiveProducts ids={[product.id]} archived={Boolean(product.archivedAt)} />
      </PageHeader>
      <ProductForm product={product} taxRates={taxRates.filter((rate) => !rate.archivedAt || rate.id === product.taxRateId)} currency={ctx.org.baseCurrency} />
    </>
  );
});
