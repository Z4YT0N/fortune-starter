'use client';

import { IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { navigation } from '@/core/permissions/catalogue';
import { useDebounce } from '@/hooks/use-debounce';
import type { SearchHit } from '@/modules/types';

type Results = { group: string; hits: SearchHit[] }[];

/** Ctrl+K anywhere. Searches the records the person may read, and the menu. */
export function GlobalSearch({ permissions }: { permissions: string[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const query = useDebounce(q.trim(), 200);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'KeyK' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const {
    data = [],
    isFetching,
    isError
  } = useQuery<Results>({
    queryKey: ['search', query],
    enabled: open && query.length > 1,
    placeholderData: (previous) => previous,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    }
  });
  const results = query.length > 1 ? data : [];
  const pages = navigation.filter((item) => permissions.includes(item.permission) && (!q || t(item.label as 'overview.nav').includes(q)));
  const go = (href: string) => {
    setOpen(false);
    setQ('');
    router.push(href);
  };

  return (
    <>
      <Button
        variant='outline'
        onClick={() => setOpen(true)}
        className='h-9 w-9 justify-start px-2.5 text-muted-foreground sm:w-72 dark:bg-transparent'
        aria-label={t('shell.search')}
      >
        <IconSearch />
        <span className='hidden flex-1 text-start sm:inline'>{t('shell.search')}</span>
        <bdi dir='ltr' className='hidden text-xs sm:inline'>
          Ctrl K
        </bdi>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='top-[12svh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl' showCloseButton={false}>
          <DialogTitle className='sr-only'>{t('shell.search')}</DialogTitle>
          <Command shouldFilter={false}>
            <CommandInput value={q} onValueChange={setQ} placeholder={t('shell.searchPlaceholder')} />
            <CommandList>
              {results.map(({ group, hits }) => (
                <CommandGroup key={group} heading={t(group as 'overview.nav')}>
                  {hits.map((hit) => (
                    <CommandItem key={hit.id} value={hit.id} onSelect={() => go(hit.href)}>
                      <bdi className='truncate'>{hit.title}</bdi>
                      {hit.subtitle && <bdi className='ms-auto shrink-0 text-sm text-muted-foreground'>{hit.subtitle}</bdi>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
              {pages.length > 0 && (
                <CommandGroup heading={t('shell.pages')}>
                  {pages.map((item) => (
                    <CommandItem key={item.href} value={item.href} onSelect={() => go(item.href)}>
                      <item.icon className='size-4 text-muted-foreground' />
                      {t(item.label as 'overview.nav')}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {query.length > 1 && !results.length && !pages.length && (
                <p className='px-3 py-8 text-center text-muted-foreground'>
                  {isError ? t('errors.unexpected') : isFetching ? t('common.loading') : t('shell.noResults', { q: query })}
                </p>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
