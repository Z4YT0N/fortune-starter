'use client';

import { IconBookmark, IconColumns3, IconDownload, IconFilter, IconSearch, IconTrash, IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DayPicker } from '@/components/forms/fields';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { viewQuery, type ListState } from '@/core/lists/state';
import { deleteView, saveView } from '@/core/saved-views/actions';
import { useAction } from '@/hooks/use-action';
import type { Column, Filter, SavedView } from './types';
import type { useListUrl } from './use-list-url';

type Url = ReturnType<typeof useListUrl>;

export function Toolbar<Row>({
  list,
  state,
  columns,
  filters,
  views,
  url,
  selection,
  children
}: {
  list: string;
  state: ListState;
  columns: Column<Row>[];
  filters: Filter[];
  views?: SavedView[];
  url: Url;
  selection: string[];
  children?: ReactNode;
}) {
  const t = useTranslations('table');
  const active = Object.keys(state.filters).length;
  const exportQuery = new URLSearchParams(url.params);
  if (selection.length) exportQuery.set('ids', selection.join(','));
  return (
    <div className='flex flex-wrap items-center gap-1.5 border-b p-2'>
      <SearchBox key={state.q ? 'filled' : 'empty'} value={state.q} onChange={(q) => url.set({ q })} />
      {filters.length > 0 && (
        <Popover>
          <PopoverTrigger render={<Button variant='outline' />}>
            <IconFilter />
            {t('filters')}
            {active > 0 && <span className='grid size-4.5 place-items-center rounded-full bg-primary text-xs text-primary-foreground'>{active}</span>}
          </PopoverTrigger>
          <PopoverContent align='start' className='max-h-[70svh] w-64 gap-4 overflow-y-auto p-3'>
            {filters.map((filter) => (
              <FilterControl
                key={filter.key}
                filter={filter}
                values={state.filters[filter.key] ?? []}
                onChange={(values) => url.set({ [filter.key]: values })}
              />
            ))}
            {active > 0 && (
              <Button variant='ghost' size='sm' onClick={() => url.set(Object.fromEntries(filters.map((filter) => [filter.key, null])))}>
                <IconX />
                {t('clearFilters')}
              </Button>
            )}
          </PopoverContent>
        </Popover>
      )}
      {children}
      <div className='ms-auto flex items-center gap-1'>
        {views && <Views list={list} views={views} url={url} />}
        <Popover>
          <PopoverTrigger render={<Button variant='ghost' size='icon' className='hidden md:inline-flex' aria-label={t('columns')} title={t('columns')} />}>
            <IconColumns3 />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-52 gap-1 p-2'>
            {columns
              .filter((column) => !column.fixed)
              .map((column) => (
                <label key={column.key} className='flex h-8 items-center gap-2 rounded-sm px-1.5 hover:bg-muted'>
                  <Checkbox
                    checked={!state.hide.includes(column.key)}
                    onCheckedChange={(on) =>
                      url.set({ hide: on ? state.hide.filter((key) => key !== column.key) : [...state.hide, column.key], page: String(state.page) })
                    }
                  />
                  {column.label}
                </label>
              ))}
          </PopoverContent>
        </Popover>
        <a
          href={`/api/export/${list}?${exportQuery}`}
          className={buttonVariants({ variant: 'ghost', size: 'icon' })}
          aria-label={t('export')}
          title={t('export')}
          download
        >
          <IconDownload />
        </a>
      </div>
    </div>
  );
}

/** Searches while typing, a moment after the last key. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useTranslations('table');
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: string, delay = 300) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(next.trim()), delay);
  };
  return (
    <div className='relative w-full sm:w-64'>
      <IconSearch className='absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
      <Input
        type='search'
        value={text}
        dir='auto'
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && change(text, 0)}
        placeholder={t('search')}
        aria-label={t('search')}
        className='px-8 rtl:text-right'
      />
    </div>
  );
}

function FilterControl({ filter, values, onChange }: { filter: Filter; values: string[]; onChange: (values: string[]) => void }) {
  if (filter.kind === 'day') {
    return (
      <div className='space-y-1'>
        <p className='text-sm font-medium'>{filter.label}</p>
        <DayPicker value={values[0]} onChange={(day) => onChange(day ? [day] : [])} clearable aria-label={filter.label} />
      </div>
    );
  }
  if (filter.kind === 'switch') {
    return (
      <label className='flex items-center justify-between text-sm font-medium'>
        {filter.label}
        <Switch checked={values.includes('yes')} onCheckedChange={(on) => onChange(on ? ['yes'] : [])} />
      </label>
    );
  }
  return (
    <fieldset>
      <legend className='mb-1 text-sm font-medium'>{filter.label}</legend>
      {filter.options.map((option) => (
        <label key={option.value} className='flex h-7 items-center gap-2'>
          <Checkbox
            checked={values.includes(option.value)}
            onCheckedChange={(on) =>
              onChange(on ? (filter.single ? [option.value] : [...values, option.value]) : values.filter((value) => value !== option.value))
            }
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

function Views({ list, views, url }: { list: string; views: SavedView[]; url: Url }) {
  const t = useTranslations('table');
  const [name, setName] = useState('');
  const current = viewQuery(new URLSearchParams(url.params));
  const save = useAction(saveView, { done: t('viewSaved'), onSuccess: () => setName('') });
  const remove = useAction(deleteView, { done: t('viewDeleted') });
  return (
    <Popover>
      <PopoverTrigger render={<Button variant='ghost' size='icon' aria-label={t('views')} title={t('views')} />}>
        <IconBookmark />
      </PopoverTrigger>
      <PopoverContent align='end' className='w-72 gap-2 p-3'>
        <p className='font-medium'>{t('views')}</p>
        {views.length > 0 && (
          <ul>
            {views.map((view) => (
              <li key={view.id} className='flex items-center'>
                <Button
                  variant={view.query === current ? 'secondary' : 'ghost'}
                  className='flex-1 justify-start truncate'
                  onClick={() => url.replace(view.query)}
                >
                  {view.name}
                </Button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  disabled={remove.pending}
                  onClick={() => remove.run({ id: view.id })}
                  aria-label={`${t('viewDeleted')} ${view.name}`}
                >
                  <IconTrash />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {current ? (
          <form
            className='flex gap-1.5'
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) save.run({ list, name, query: current });
            }}
          >
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={t('viewName')} aria-label={t('viewName')} maxLength={60} />
            <Button type='submit' disabled={save.pending || !name.trim()}>
              {t('saveView')}
            </Button>
          </form>
        ) : (
          !views.length && <p className='text-sm text-muted-foreground'>{t('noViews')}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
