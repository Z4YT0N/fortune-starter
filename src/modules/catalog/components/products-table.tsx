'use client';

import { IconArchive, IconRestore } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Ltr, Money, Name } from '@/components/values';
import { useAction } from '@/hooks/use-action';
import { currencyExponent, parseDecimal, toMinor, trimDecimal } from '@/lib/money';
import { localName } from '@/lib/text';
import { setProductsArchived } from '../actions';
import type { ProductRow } from '../list';

export function ProductsTable({ data, views, canWrite, currency }: { data: ListData<ProductRow>; views: SavedView[]; canWrite: boolean; currency: string }) {
  const t = useTranslations('catalog');
  const table = useTranslations('table');
  const locale = useLocale();
  const archived = data.state.filters.archived?.includes('yes') ?? false;
  return (
    <DataTable
      list='products'
      data={data}
      views={views}
      href={canWrite ? (row) => `/products/${row.id}` : undefined}
      columns={[
        { key: 'name', label: t('fields.name'), sortable: true, fixed: true, phone: 'title', cell: (row) => <Name>{localName(row, locale)}</Name> },
        { key: 'sku', label: t('fields.sku'), sortable: true, phone: 'meta', cell: (row) => row.sku && <Ltr>{row.sku}</Ltr> },
        { key: 'kind', label: t('fields.kind'), phone: 'meta', cell: (row) => t(`kinds.${row.kind}`) },
        { key: 'unit', label: t('fields.unit'), cell: (row) => row.unit },
        { key: 'tax', label: t('fields.tax'), cell: (row) => <Ltr>{trimDecimal(row.taxRate)}%</Ltr> },
        {
          key: 'unitPrice',
          label: t('fields.unitPrice'),
          sortable: true,
          align: 'number',
          phone: 'value',
          cell: (row) => <Money amount={Number(toMinor(parseDecimal(row.unitPrice), currencyExponent(currency)))} currency={currency} locale={locale} />
        }
      ]}
      filters={[
        {
          key: 'kind',
          label: t('fields.kind'),
          kind: 'choice',
          options: (['product', 'service'] as const).map((value) => ({ value, label: t(`kinds.${value}`) }))
        },
        { key: 'archived', label: table('archivedOnly'), kind: 'switch' }
      ]}
      bulk={canWrite ? ({ ids, clear }) => <ArchiveProducts ids={ids} archived={archived} onDone={clear} /> : undefined}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/products/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}

export function ArchiveProducts({ ids, archived, onDone }: { ids: string[]; archived: boolean; onDone?: () => void }) {
  const t = useTranslations('catalog');
  const common = useTranslations('common');
  const { run, pending } = useAction(setProductsArchived, {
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
