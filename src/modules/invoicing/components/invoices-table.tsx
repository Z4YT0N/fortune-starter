'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { buttonVariants } from '@/components/ui/button';
import { Day, Ltr, Money, Name } from '@/components/values';
import { localName } from '@/lib/text';
import type { InvoiceRow } from '../list';
import { InvoiceStateTag } from './state-tag';

const STATES = ['draft', 'unpaid', 'partial', 'overdue', 'paid', 'overpaid', 'credited'] as const;

export function InvoicesTable({ data, views, canWrite }: { data: ListData<InvoiceRow>; views: SavedView[]; canWrite: boolean }) {
  const t = useTranslations('invoicing');
  const table = useTranslations('table');
  const locale = useLocale();
  return (
    <DataTable
      list='invoices'
      data={data}
      views={views}
      href={(row) => `/invoices/${row.id}`}
      columns={[
        {
          key: 'number',
          label: t('fields.number'),
          sortable: true,
          fixed: true,
          phone: 'meta',
          cell: (row) => (row.number ? <Ltr>{row.number}</Ltr> : <span className='text-muted-foreground'>{t('draft')}</span>)
        },
        {
          key: 'customer',
          label: t('fields.customer'),
          fixed: true,
          phone: 'title',
          cell: (row) => <Name>{localName(row.buyer, locale)}</Name>
        },
        { key: 'state', label: t('fields.state'), phone: 'meta', cell: (row) => <InvoiceStateTag state={row.state} /> },
        { key: 'kind', label: t('fields.kind'), cell: (row) => t(`kinds.${row.kind}`) },
        { key: 'issueDate', label: t('fields.issueDate'), sortable: true, phone: 'meta', cell: (row) => <Day value={row.issueDate} /> },
        { key: 'dueDate', label: t('fields.dueDate'), sortable: true, cell: (row) => <Day value={row.dueDate} /> },
        {
          key: 'total',
          label: t('fields.total'),
          sortable: true,
          align: 'number',
          phone: 'value',
          cell: (row) => <Money amount={row.kind === 'credit_note' ? -row.total : row.total} currency={row.currency} locale={locale} />
        },
        {
          key: 'balance',
          label: t('fields.balance'),
          sortable: true,
          align: 'number',
          cell: (row) => row.balance !== null && row.balance !== 0 && <Money amount={row.balance} currency={row.currency} locale={locale} hideCurrency />
        }
      ]}
      filters={[
        { key: 'state', label: t('fields.state'), kind: 'choice', options: STATES.map((value) => ({ value, label: t(`states.${value}`) })) },
        {
          key: 'kind',
          label: t('fields.kind'),
          kind: 'choice',
          options: (['invoice', 'credit_note'] as const).map((value) => ({ value, label: t(`kinds.${value}`) }))
        },
        { key: 'from', label: table('from'), kind: 'day' },
        { key: 'to', label: table('to'), kind: 'day' }
      ]}
      empty={
        <EmptyState title={t('empty')} text={t('emptyText')}>
          {canWrite && (
            <Link href='/invoices/new' className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </EmptyState>
      }
    />
  );
}
