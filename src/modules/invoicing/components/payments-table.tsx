'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Status } from '@/components/status';
import { Day, Ltr, Money, Name } from '@/components/values';
import { localName } from '@/lib/text';
import type { PaymentRow } from '../list';

const METHODS = ['bank_transfer', 'cash', 'card', 'cheque', 'online'] as const;

export function PaymentsTable({ data, views }: { data: ListData<PaymentRow>; views: SavedView[] }) {
  const t = useTranslations('invoicing');
  const table = useTranslations('table');
  const locale = useLocale();
  return (
    <DataTable
      list='payments'
      data={data}
      views={views}
      href={(row) => `/invoices/${row.invoiceId}`}
      columns={[
        { key: 'number', label: t('fields.receipt'), sortable: true, fixed: true, phone: 'meta', cell: (row) => <Ltr>{row.number}</Ltr> },
        { key: 'customer', label: t('fields.customer'), phone: 'title', cell: (row) => <Name>{localName(row.buyer, locale)}</Name> },
        {
          key: 'invoice',
          label: t('kinds.invoice'),
          cell: (row) => (
            <Link href={`/invoices/${row.invoiceId}`} className='hover:underline'>
              <Ltr>{row.invoiceNumber}</Ltr>
            </Link>
          )
        },
        { key: 'paidOn', label: t('fields.paidOn'), sortable: true, phone: 'meta', cell: (row) => <Day value={row.paidOn} /> },
        { key: 'method', label: t('fields.method'), phone: 'meta', cell: (row) => t(`methods.${row.method}`) },
        { key: 'reference', label: t('fields.reference'), cell: (row) => row.reference && <Name>{row.reference}</Name> },
        { key: 'state', label: t('fields.kind'), cell: (row) => (row.voidedAt ? <Status>{t('voided')}</Status> : t(`paymentKinds.${row.kind}`)) },
        {
          key: 'amount',
          label: t('fields.amount'),
          sortable: true,
          align: 'number',
          phone: 'value',
          cell: (row) => (
            <Money
              amount={row.kind === 'refund' ? -row.amount : row.amount}
              currency={row.currency}
              locale={locale}
              className={row.voidedAt ? 'text-muted-foreground line-through' : undefined}
            />
          )
        }
      ]}
      filters={[
        {
          key: 'kind',
          label: t('fields.kind'),
          kind: 'choice',
          options: (['payment', 'refund'] as const).map((value) => ({ value, label: t(`paymentKinds.${value}`) }))
        },
        { key: 'method', label: t('fields.method'), kind: 'choice', options: METHODS.map((value) => ({ value, label: t(`methods.${value}`) })) },
        { key: 'from', label: table('from'), kind: 'day' },
        { key: 'to', label: table('to'), kind: 'day' }
      ]}
      empty={<EmptyState title={t('paymentsEmpty')} text={t('paymentsEmptyText')} />}
    />
  );
}
