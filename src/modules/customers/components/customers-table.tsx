'use client';

import { IconArchive, IconRestore } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Ltr, Name } from '@/components/values';
import { useAction } from '@/hooks/use-action';
import { localName } from '@/lib/text';
import { setCustomersArchived } from '../actions';
import type { CustomerRow } from '../list';

export function CustomersTable({ data, views, canWrite }: { data: ListData<CustomerRow>; views: SavedView[]; canWrite: boolean }) {
  const t = useTranslations('customers');
  const table = useTranslations('table');
  const locale = useLocale();
  const archived = data.state.filters.archived?.includes('yes') ?? false;
  return (
    <DataTable
      list='customers'
      data={data}
      views={views}
      href={(row) => `/customers/${row.id}`}
      columns={[
        { key: 'name', label: t('fields.name'), sortable: true, fixed: true, phone: 'title', cell: (row) => <Name>{localName(row, locale)}</Name> },
        { key: 'type', label: t('fields.type'), phone: 'meta', cell: (row) => t(`types.${row.type}`) },
        { key: 'phone', label: t('fields.phone'), phone: 'meta', cell: (row) => row.phone && <Ltr>{row.phone}</Ltr> },
        { key: 'vatNumber', label: t('fields.vatNumber'), cell: (row) => row.vatNumber && <Ltr>{row.vatNumber}</Ltr> },
        { key: 'city', label: t('fields.city'), sortable: true, phone: 'meta', cell: (row) => row.city },
        { key: 'email', label: t('fields.email'), cell: (row) => row.email && <Ltr>{row.email}</Ltr> }
      ]}
      filters={[
        {
          key: 'type',
          label: t('fields.type'),
          kind: 'choice',
          options: (['business', 'individual'] as const).map((value) => ({ value, label: t(`types.${value}`) }))
        },
        { key: 'archived', label: table('archivedOnly'), kind: 'switch' }
      ]}
      bulk={canWrite ? ({ ids, clear }) => <ArchiveButton ids={ids} archived={archived} onDone={clear} /> : undefined}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/customers/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}

/** Archives, or brings back when the list shows archived customers. */
export function ArchiveButton({ ids, archived, onDone }: { ids: string[]; archived: boolean; onDone?: () => void }) {
  const t = useTranslations('customers');
  const common = useTranslations('common');
  const { run, pending } = useAction(setCustomersArchived, {
    onSuccess: ({ count }) => {
      toast.success(t(archived ? 'restoredCount' : 'archivedCount', { count }));
      onDone?.();
    }
  });
  return (
    <Button variant='outline' disabled={pending} onClick={() => run({ ids, archived: !archived })}>
      {archived ? <IconRestore /> : <IconArchive />}
      {common(archived ? 'restore' : 'archive')}
    </Button>
  );
}
