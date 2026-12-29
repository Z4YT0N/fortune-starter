'use client';

import { IconArrowDown, IconArrowUp, IconSelector } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/states';
import { cn } from '@/lib/utils';
import { Pagination } from './pagination';
import { Toolbar } from './toolbar';
import type { Column, Filter, ListData, SavedView } from './types';
import { useListUrl } from './use-list-url';

type Props<Row> = {
  /** Key of the server's list definition: names the export and the saved views. */
  list: string;
  data: ListData<Row>;
  columns: Column<Row>[];
  filters?: Filter[];
  views?: SavedView[];
  /** Where a row leads. */
  href?: (row: Row) => string;
  /** Actions on the selected rows. Leave out to have no checkboxes. */
  bulk?: (selection: { ids: string[]; clear: () => void }) => ReactNode;
  /** Shown when the list has nothing at all, not when a filter hides everything. */
  empty: ReactNode;
  /** Beside the search box. */
  children?: ReactNode;
};

/**
 * A list that lives on the server. Search, filters, order, page and hidden columns are in the address, so
 * there is one source of truth and nothing to keep in step. Selection is the only local state.
 */
export function DataTable<Row extends { id: string }>({ list, data, columns, filters = [], views, href, bulk, empty, children }: Props<Row>) {
  const t = useTranslations('table');
  const url = useListUrl();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const { rows, total, state } = data;
  const untouched = !state.q && !Object.keys(state.filters).length;
  if (!total && untouched) return <div className='rounded-lg border bg-card'>{empty}</div>;

  const shown = columns.filter((column) => column.fixed || !state.hide.includes(column.key));
  const sorted = state.sort.replace(/^-/, '');
  const descending = state.sort.startsWith('-');
  const chosen = rows.filter((row) => selected.has(row.id)).map((row) => row.id);
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };
  const toggleAll = (on: boolean) => setSelected(on ? new Set(rows.map((row) => row.id)) : new Set());
  const clear = () => setSelected(new Set());
  const at = (place: Column<Row>['phone']) => columns.filter((column) => column.phone === place);

  return (
    <div className='rounded-lg border bg-card'>
      <Toolbar list={list} state={state} columns={columns} filters={filters} views={views} url={url} selection={chosen}>
        {children}
      </Toolbar>

      {bulk && chosen.length > 0 && (
        <div className='flex flex-wrap items-center gap-2 border-b bg-accent px-3 py-1.5' role='status'>
          <span className='font-medium'>{t('selected', { count: chosen.length })}</span>
          <div className='ms-auto flex items-center gap-2'>
            {bulk({ ids: chosen, clear })}
            <Button variant='ghost' size='sm' onClick={clear}>
              {t('clearSelection')}
            </Button>
          </div>
        </div>
      )}

      <div className={cn('transition-opacity', url.pending && 'opacity-55')} aria-busy={url.pending}>
        {!rows.length ? (
          <EmptyState title={t('noMatch')} text={t('noMatchText')} className='py-12'>
            <Button variant='outline' onClick={() => url.replace('')}>
              {t('clearFilters')}
            </Button>
          </EmptyState>
        ) : (
          <>
            <div className='hidden overflow-x-auto md:block'>
              <table className='w-full'>
                <thead>
                  <tr className='border-b text-sm text-muted-foreground'>
                    {bulk && (
                      <th className='w-10 ps-3'>
                        <Checkbox
                          aria-label={t('selectAll')}
                          checked={chosen.length === rows.length}
                          indeterminate={chosen.length > 0 && chosen.length < rows.length}
                          onCheckedChange={(on) => toggleAll(Boolean(on))}
                        />
                      </th>
                    )}
                    {shown.map((column) => (
                      <th
                        key={column.key}
                        scope='col'
                        className={cn('h-9 px-3 text-start font-medium whitespace-nowrap', column.align === 'number' && 'text-right')}
                        aria-sort={sorted === column.key ? (descending ? 'descending' : 'ascending') : undefined}
                      >
                        {column.sortable ? (
                          <button
                            type='button'
                            className={cn('inline-flex items-center gap-1 rounded-sm hover:text-foreground', sorted === column.key && 'text-foreground')}
                            onClick={() => url.set({ sort: sorted === column.key && !descending ? `-${column.key}` : column.key })}
                          >
                            {column.label}
                            {sorted !== column.key ? (
                              <IconSelector className='size-3.5 opacity-50' />
                            ) : descending ? (
                              <IconArrowDown className='size-3.5' />
                            ) : (
                              <IconArrowUp className='size-3.5' />
                            )}
                          </button>
                        ) : (
                          column.label
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className={cn('group border-b last:border-0 hover:bg-muted/60', selected.has(row.id) && 'bg-accent/60')}>
                      {bulk && (
                        <td className='w-10 ps-3'>
                          <Checkbox aria-label={t('selectRow')} checked={selected.has(row.id)} onCheckedChange={(on) => toggle(row.id, Boolean(on))} />
                        </td>
                      )}
                      {shown.map((column, index) => (
                        <td key={column.key} className={cn('h-10 px-3 py-1.5', column.align === 'number' && 'text-right', column.className)}>
                          {index === 0 && href ? (
                            <Link href={href(row)} className='font-medium hover:underline'>
                              {column.cell(row)}
                            </Link>
                          ) : (
                            column.cell(row)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className='md:hidden'>
              {rows.map((row) => {
                const content = (
                  <>
                    <span className='flex items-baseline justify-between gap-3'>
                      <span className='min-w-0 truncate font-medium'>
                        {at('title').map((column) => (
                          <span key={column.key}>{column.cell(row)}</span>
                        ))}
                      </span>
                      <span className='shrink-0 font-medium'>
                        {at('value').map((column) => (
                          <span key={column.key}>{column.cell(row)}</span>
                        ))}
                      </span>
                    </span>
                    <span className='mt-0.5 flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground'>
                      {at('meta').map((column) => (
                        <span key={column.key}>{column.cell(row)}</span>
                      ))}
                    </span>
                  </>
                );
                return (
                  <li key={row.id} className='border-b last:border-0'>
                    {href ? (
                      <Link href={href(row)} className='block px-4 py-2.5 active:bg-muted'>
                        {content}
                      </Link>
                    ) : (
                      <div className='px-4 py-2.5'>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <Pagination state={state} total={total} url={url} />
    </div>
  );
}
