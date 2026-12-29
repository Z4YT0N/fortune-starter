'use client';

import { useTranslations } from 'next-intl';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Status, type Tone } from '@/components/status';
import { LoadingButton } from '@/components/ui/loading-button';
import { DateTime, Ltr } from '@/components/values';
import { retryJob } from '@/core/jobs/actions';
import type { JobRow } from '@/core/jobs/list';
import { useAction } from '@/hooks/use-action';

const TONES: Record<JobRow['status'], Tone> = { queued: 'neutral', running: 'info', done: 'success', dead: 'danger' };

export function JobsTable({ data, timeZone }: { data: ListData<JobRow>; timeZone: string }) {
  const t = useTranslations('jobs');
  const all = useTranslations();
  // `invoicing.send` is named by its module under `invoicing.job.invoicing_send`; the platform's own are here.
  const name = (type: string) => {
    const key = type.replaceAll('.', '_');
    for (const path of [`jobs.types.${key}`, `${type.split('.')[0]}.job.${key}`]) if (all.has(path as 'jobs.title')) return all(path as 'jobs.title');
    return type;
  };
  return (
    <DataTable
      list='jobs'
      data={data}
      columns={[
        { key: 'type', label: t('type'), fixed: true, phone: 'title', cell: (row) => name(row.type) },
        {
          key: 'status',
          label: t('status'),
          fixed: true,
          phone: 'value',
          cell: (row) => <Status tone={TONES[row.status]}>{t(`statuses.${row.status}`)}</Status>
        },
        { key: 'attempts', label: t('attempts'), align: 'number', cell: (row) => <Ltr>{`${row.attempts}/${row.maxAttempts}`}</Ltr> },
        { key: 'createdAt', label: t('created'), sortable: true, phone: 'meta', cell: (row) => <DateTime value={row.createdAt} timeZone={timeZone} /> },
        {
          key: 'error',
          label: t('error'),
          phone: 'meta',
          cell: (row) => row.lastError && <Ltr className='line-clamp-2 max-w-md text-sm text-muted-foreground'>{row.lastError}</Ltr>
        },
        { key: 'retry', label: '', fixed: true, phone: 'meta', cell: (row) => row.status === 'dead' && <Retry id={row.id} /> }
      ]}
      filters={[
        {
          key: 'status',
          label: t('status'),
          kind: 'choice',
          options: (['queued', 'running', 'done', 'dead'] as const).map((value) => ({ value, label: t(`statuses.${value}`) }))
        }
      ]}
      empty={<EmptyState title={t('empty')} />}
    />
  );
}

function Retry({ id }: { id: string }) {
  const t = useTranslations('jobs');
  const { run, pending } = useAction(retryJob, { done: t('retried') });
  return (
    <LoadingButton variant='outline' size='sm' loading={pending} disabled={pending} onClick={() => run({ id })}>
      {t('retry')}
    </LoadingButton>
  );
}
