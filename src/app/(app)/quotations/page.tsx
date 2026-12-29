import { IconPlus } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PageHeader } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { QuotationsTable } from '@/modules/quotations/components/quotations-table';
import { quotationsList } from '@/modules/quotations/list';

export default definePage({ permission: 'quotations.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('quotations'), loadList(ctx, quotationsList, search), listViews(ctx, 'quotations')]);
  const canWrite = ctx.can('quotations.write');
  return (
    <>
      <PageHeader title={t('title')}>
        {canWrite && (
          <Link href='/quotations/new' className={buttonVariants()}>
            <IconPlus />
            {t('new')}
          </Link>
        )}
      </PageHeader>
      <QuotationsTable data={data} views={views} canWrite={canWrite} />
    </>
  );
});
