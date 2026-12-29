'use client';

import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PAGE_SIZES, type ListState } from '@/core/lists/state';
import type { useListUrl } from './use-list-url';

export function Pagination({ state, total, url }: { state: ListState; total: number; url: ReturnType<typeof useListUrl> }) {
  const t = useTranslations('table');
  if (total <= PAGE_SIZES[0]) return null;
  const pages = Math.ceil(total / state.size);
  const from = (state.page - 1) * state.size + 1;
  return (
    <footer className='flex items-center gap-2 border-t px-3 py-1.5 text-sm'>
      <span className='text-muted-foreground'>{t('range', { from, to: Math.min(total, from + state.size - 1), total: total.toLocaleString('en-US') })}</span>
      <div className='ms-auto flex items-center gap-1'>
        <span className='hidden text-muted-foreground sm:inline'>{t('pageSize')}</span>
        <Select value={String(state.size)} onValueChange={(size) => url.set({ size })}>
          <SelectTrigger size='sm' aria-label={t('pageSize')} className='me-2'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant='ghost' size='icon-sm' aria-label={t('previous')} disabled={state.page <= 1} onClick={() => url.set({ page: String(state.page - 1) })}>
          <IconChevronLeft className='rtl:rotate-180' />
        </Button>
        <Button variant='ghost' size='icon-sm' aria-label={t('next')} disabled={state.page >= pages} onClick={() => url.set({ page: String(state.page + 1) })}>
          <IconChevronRight className='rtl:rotate-180' />
        </Button>
      </div>
    </footer>
  );
}
