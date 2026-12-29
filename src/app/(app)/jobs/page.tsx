import { getTranslations } from 'next-intl/server';
import { JobsTable } from '@/components/jobs-table';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { jobsList } from '@/core/jobs/list';
import { loadList } from '@/core/lists/define-list';

export default definePage({ permission: 'jobs.manage' }, async ({ ctx, search }) => {
  const [t, data] = await Promise.all([getTranslations('jobs'), loadList(ctx, jobsList, search)]);
  return (
    <>
      <PageHeader title={t('title')} />
      <JobsTable data={data} timeZone={ctx.org.timezone} />
    </>
  );
});
