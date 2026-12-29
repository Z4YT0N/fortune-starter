import { IconDownload } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Panel } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { Ltr, Money, Name } from '@/components/values';
import { withOrg, type Context } from '@/core/context/context';
import { formatQuantity } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Period } from '../period';
import type { Report, ReportColumn, ReportRow } from '../reports';

const ROWS = 12;

/** Draws any report from its columns. */
export async function ReportPanel({ report, period, ctx, chart }: { report: Report; period: Period; ctx: Context; chart?: (rows: ReportRow[]) => ReactNode }) {
  const t = await getTranslations('reports');
  const table = await getTranslations('table');
  const rows = await withOrg(ctx, (tx) => report.load(tx, { ...period, ctx, limit: report.totals ? 1000 : ROWS }));
  const query = report.usesPeriod ? `?from=${period.from}&to=${period.to}` : '';
  const note = report.key === 'aging' || report.key === 'products' ? t(`notes.${report.key}`) : null;
  const money = (amount: number) => <Money amount={amount} currency={ctx.org.baseCurrency} locale={ctx.locale} hideCurrency />;
  const cell = (row: ReportRow, column: ReportColumn) => {
    const value = row[column.key];
    if (value === null) return null;
    if (column.type === 'money') return value ? money(value as number) : <span className='text-muted-foreground'>0</span>;
    if (column.type === 'number') return <Ltr>{formatQuantity(String(value))}</Ltr>;
    if (column.key === 'category') return t(`categories.${value as 'S'}`);
    if (row.customerId && column.key === 'name' && ctx.can('customers.read')) {
      return (
        <Link href={`/customers/${row.customerId}`} className='hover:underline'>
          <Name>{String(value)}</Name>
        </Link>
      );
    }
    return <Name>{String(value)}</Name>;
  };
  return (
    <Panel
      flush
      title={
        <>
          {t(`names.${report.key as 'vat'}`)}
          {note && <span className='ms-2 text-sm font-normal text-muted-foreground'>{note}</span>}
        </>
      }
      actions={
        <a
          href={`/api/reports/${report.key}${query}`}
          download
          className={buttonVariants({ variant: 'ghost', size: 'icon' })}
          aria-label={`${table('export')}: ${t(`names.${report.key as 'vat'}`)}`}
          title={table('export')}
        >
          <IconDownload />
        </a>
      }
    >
      {rows.length === 0 ? (
        <p className='px-4 py-6 text-muted-foreground'>{t('empty')}</p>
      ) : (
        <>
          {chart && <div className='border-b px-4 pt-6 pb-2'>{chart(rows)}</div>}
          <div className='overflow-x-auto'>
            <table className='w-full'>
              <thead>
                <tr className='border-b text-sm text-muted-foreground'>
                  {report.columns.map((column) => (
                    <th
                      key={column.key}
                      scope='col'
                      className={cn('h-9 px-4 text-start font-medium whitespace-nowrap', column.type !== 'text' && 'text-right')}
                    >
                      {t(`columns.${column.label as 'net'}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index} className='border-b last:border-0'>
                    {report.columns.map((column, position) => (
                      <td
                        key={column.key}
                        className={cn('h-9 px-4 py-1', column.type !== 'text' && 'text-right', position === 0 ? 'min-w-28' : 'whitespace-nowrap')}
                      >
                        {cell(row, column)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {report.totals && rows.length > 1 && (
                <tfoot>
                  <tr className='border-t border-input font-semibold'>
                    {report.columns.map((column, position) => (
                      <td key={column.key} className={cn('h-10 px-4', column.type !== 'text' && 'text-right')}>
                        {position === 0
                          ? t('total')
                          : column.type === 'money'
                            ? money(rows.reduce((total, row) => total + (row[column.key] as number), 0))
                            : column.type === 'number'
                              ? rows.reduce((total, row) => total + (row[column.key] as number), 0)
                              : null}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}
