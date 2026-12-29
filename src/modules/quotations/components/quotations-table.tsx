'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { buttonVariants } from '@/components/ui/button';
import { Day, Ltr, Money, Name } from '@/components/values';
import { localName } from '@/lib/text';
import { QUOTATION_STATES } from '../input';
import type { QuotationRow } from '../list';
import { QuotationStateTag } from './state-tag';

export function QuotationsTable({ data, views, canWrite }: { data: ListData<QuotationRow>; views: SavedView[]; canWrite: boolean }) {
  const t = useTranslations('quotations');
  const table = useTranslations('table');
  const locale = useLocale();
  return (
    <DataTable
      list='quotations'
      data={data}
      views={views}
      href={(row) => `/quotations/${row.id}`}
      columns={[
        { key: 'number', label: t('fields.number'), sortable: true, fixed: true, phone: 'meta', cell: (row) => <Ltr>{row.number}</Ltr> },
        { key: 'customer', label: t('fields.customer'), fixed: true, phone: 'title', cell: (row) => <Name>{localName(row.buyer, locale)}</Name> },
        { key: 'state', label: t('fields.state'), phone: 'meta', cell: (row) => <QuotationStateTag state={row.state} /> },
        { key: 'issueDate', label: t('fields.issueDate'), sortable: true, phone: 'meta', cell: (row) => <Day value={row.issueDate} /> },
        { key: 'validUntil', label: t('fields.validUntil'), sortable: true, cell: (row) => <Day value={row.validUntil} /> },
        {
          key: 'total',
          label: t('fields.total'),
          sortable: true,
          align: 'number',
          phone: 'value',
          cell: (row) => <Money amount={row.total} currency={row.currency} locale={locale} />
        }
      ]}
      filters={[
        { key: 'state', label: t('fields.state'), kind: 'choice', options: QUOTATION_STATES.map((value) => ({ value, label: t(`states.${value}`) })) },
        { key: 'from', label: table('from'), kind: 'day' },
        { key: 'to', label: table('to'), kind: 'day' }
      ]}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/quotations/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}
