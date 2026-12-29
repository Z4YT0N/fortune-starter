'use client';

import { useTranslations } from 'next-intl';
import { DataTable } from '@/components/data-table/data-table';
import type { ListData, SavedView } from '@/components/data-table/types';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Ltr, Name } from '@/components/values';
import type { AuditRow } from '@/core/audit/list';
import type { AuditChanges } from '@/core/audit/schema';

const ENTITIES = [
  'account',
  'member',
  'role',
  'organisation',
  'settings',
  'tax_rate',
  'file',
  'customer',
  'product',
  'quotation',
  'invoice',
  'payment',
  'job',
  'list'
] as const;

export function AuditTable({ data, views, people }: { data: ListData<AuditRow>; views: SavedView[]; people: { value: string; label: string }[] }) {
  const t = useTranslations('audit');
  const table = useTranslations('table');
  // An action without a text shows its code, so a new module is never invisible in the log.
  const action = (key: string) => (t.has(`actions.${key}` as 'actions.file.added') ? t(`actions.${key}` as 'actions.file.added') : key);
  return (
    <DataTable
      list='audit'
      data={data}
      views={views}
      columns={[
        { key: 'createdAt', label: t('time'), sortable: true, fixed: true, phone: 'meta', cell: (row) => <Ltr className='whitespace-nowrap'>{row.time}</Ltr> },
        {
          key: 'who',
          label: t('who'),
          fixed: true,
          phone: 'title',
          cell: (row) => (row.actorId ? <Actor name={row.actorName} email={row.actorEmail} /> : t('system'))
        },
        { key: 'what', label: t('what'), phone: 'meta', cell: (row) => action(row.action) },
        { key: 'record', label: t('record'), phone: 'meta', cell: (row) => row.entityLabel && <Name>{row.entityLabel}</Name> },
        { key: 'changes', label: t('changes'), cell: (row) => row.changes && <Changes changes={row.changes} /> },
        { key: 'address', label: t('address'), cell: (row) => row.ipAddress && <Ltr className='text-muted-foreground'>{row.ipAddress}</Ltr> }
      ]}
      filters={[
        ...(people.length ? [{ key: 'actor', label: t('who'), kind: 'choice' as const, options: people }] : []),
        { key: 'entity', label: t('record'), kind: 'choice', options: ENTITIES.map((value) => ({ value, label: t(`entities.${value}`) })) },
        { key: 'from', label: table('from'), kind: 'day' },
        { key: 'to', label: table('to'), kind: 'day' }
      ]}
      empty={<EmptyState title={t('empty')} />}
    />
  );
}

const Actor = ({ name, email }: { name: string; email: string | null }) => (
  <>
    <Name>{name}</Name>
    {email && <Ltr className='block text-xs text-muted-foreground rtl:text-right'>{email}</Ltr>}
  </>
);

/** A code such as `cancelled` or `email` is shown as its text, if `audit.values` has one. */
const show = (value: unknown, comma: string, text: (code: string) => string): string =>
  value === null || value === undefined || value === ''
    ? '-'
    : Array.isArray(value)
      ? value.map((item) => show(item, comma, text)).join(comma) || '-'
      : typeof value === 'object'
        ? JSON.stringify(value)
        : text(String(value));

function Changes({ changes }: { changes: AuditChanges }) {
  const t = useTranslations('audit');
  const party = useTranslations('partyFields');
  const comma = useTranslations('common')('comma');
  const label = (key: string) =>
    t.has(`fields.${key}` as 'fields.total') ? t(`fields.${key}` as 'fields.total') : party.has(key as 'name') ? party(key as 'name') : key;
  const text = (code: string) => (/^\w+$/.test(code) && t.has(`values.${code}` as 'values.email') ? t(`values.${code}` as 'values.email') : code);
  const entries = Object.entries(changes);
  return (
    <Popover>
      <PopoverTrigger render={<Button variant='ghost' size='sm' className='-ms-2.5 max-w-56 justify-start font-normal' />}>
        <span className='truncate'>{entries.map(([key]) => label(key)).join(comma)}</span>
      </PopoverTrigger>
      <PopoverContent align='start' className='max-h-80 w-96 max-w-[90vw] overflow-auto p-0'>
        <table className='w-full text-sm'>
          <thead>
            <tr className='border-b text-muted-foreground'>
              <td />
              <th className='px-3 py-1.5 text-start font-medium'>{t('from')}</th>
              <th className='px-3 py-1.5 text-start font-medium'>{t('to')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(([key, change]) => (
              <tr key={key} className='border-b align-top last:border-0'>
                <th scope='row' className='px-3 py-1.5 text-start font-medium'>
                  {label(key)}
                </th>
                <td className='px-3 py-1.5 break-words text-muted-foreground'>
                  <Name>{show(change.from, comma, text)}</Name>
                </td>
                <td className='px-3 py-1.5 break-words'>
                  <Name>{show(change.to, comma, text)}</Name>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  );
}
