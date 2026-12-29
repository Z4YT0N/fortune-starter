import { IconPlus } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { CustomersTable } from '@/modules/customers/components/customers-table';
import { customersList } from '@/modules/customers/list';

export default definePage({ permission: 'customers.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('customers'), loadList(ctx, customersList, search), listViews(ctx, 'customers')]);
  const canWrite = ctx.can('customers.write');
  return (
    <>
      <PageHeader title={t('title')}>
        {canWrite && (
          <Link href='/customers/new' className={buttonVariants()}>
            <IconPlus />
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <CustomersTable data={data} views={views} canWrite={canWrite} />
    </>
  );
});
