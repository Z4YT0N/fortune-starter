import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page';
import { EmptyState } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { definePage } from '@/core/context/define-page';
import { moduleServers } from '@/modules/server';

/** Each module adds its own blocks; a person sees the ones their role allows. */
export default definePage({ permission: null }, async ({ ctx }) => {
  const t = await getTranslations('overview');
  const blocks = moduleServers
    .flatMap((module) => module.overview ?? [])
    .filter((block) => ctx.can(block.permission))
    .toSorted((a, b) => a.order - b.order);
  return (
    <>
      <PageHeader title={t('hello', { name: ctx.user.name.split(' ')[0] })} />
      <div className='space-y-4'>
        {blocks.map(({ key, render: Block }) => (
          <Suspense key={key} fallback={<Skeleton className='h-52 rounded-lg' />}>
            <Block ctx={ctx} />
          </Suspense>
        ))}
        {!blocks.length && <EmptyState title={t('empty')} text={t('emptyText')} />}
      </div>
    </>
  );
});
