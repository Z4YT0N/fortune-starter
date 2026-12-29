import { IconPlus } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { ProductsTable } from '@/modules/catalog/components/products-table';
import { productsList } from '@/modules/catalog/list';

export default definePage({ permission: 'products.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('catalog'), loadList(ctx, productsList, search), listViews(ctx, 'products')]);
  const canWrite = ctx.can('products.write');
  return (
    <>
      <PageHeader title={t('title')}>
        {canWrite && (
          <Link href='/products/new' className={buttonVariants()}>
            <IconPlus />
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <ProductsTable data={data} views={views} canWrite={canWrite} currency={ctx.org.baseCurrency} />
    </>
  );
});
