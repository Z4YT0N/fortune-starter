import { IconPlus } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { InvoicesTable } from '@/modules/invoicing/components/invoices-table';
import { invoicesList } from '@/modules/invoicing/list';

export default definePage({ permission: 'invoices.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('invoicing'), loadList(ctx, invoicesList, search), listViews(ctx, 'invoices')]);
  const canWrite = ctx.can('invoices.write');
  return (
    <>
      <PageHeader title={t('title')}>
        {canWrite && (
          <Link href='/invoices/new' className={buttonVariants()}>
            <IconPlus />
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <InvoicesTable data={data} views={views} canWrite={canWrite} />
    </>
  );
});
