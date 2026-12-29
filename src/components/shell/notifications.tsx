'use client';

import { IconBell } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DateTime } from '@/components/values';
import { markNotificationsRead } from '@/core/notifications/actions';
import { cn } from '@/lib/utils';

type Item = { id: string; type: string; params: Record<string, string | number>; href: string | null; readAt: string | null; createdAt: string };
type Feed = { unread: number; items: Item[] };

/** Asks once a minute while the page is visible. A business system rarely needs more. */
export function Notifications({ timeZone }: { timeZone: string }) {
  const t = useTranslations('notifications');
  const router = useRouter();
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ['notifications'],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Feed> => {
      const response = await fetch('/api/notifications');
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    }
  });
  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];
  const read = async (ids?: string[]) => {
    await markNotificationsRead({ ids });
    await client.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant='ghost' size='icon-lg' className='relative' aria-label={unread ? t('unread', { count: unread }) : t('title')} />}
      >
        <IconBell className='size-5' stroke={1.6} />
        {unread > 0 && (
          <span className='absolute end-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.625rem] leading-none font-semibold text-white dark:text-black'>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-88 max-w-[92vw] gap-0 p-0'>
        <div className='flex h-11 items-center justify-between border-b px-3'>
          <h2 className='text-base font-semibold'>{t('title')}</h2>
          {unread > 0 && (
            <Button variant='ghost' size='sm' onClick={() => read()}>
              {t('readAll')}
            </Button>
          )}
        </div>
        <ul className='max-h-96 overflow-y-auto'>
          {items.map((item) => (
            <li key={item.id} className='border-b last:border-0'>
              <button
                type='button'
                className='flex w-full gap-2.5 px-3 py-2.5 text-start hover:bg-muted'
                onClick={() => {
                  if (!item.readAt) void read([item.id]);
                  if (item.href) router.push(item.href);
                }}
              >
                <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', item.readAt ? 'bg-transparent' : 'bg-primary')} />
                <span className='min-w-0'>
                  <span className='block text-base'>{t(`types.${item.type as 'payment_received'}`, item.params as never)}</span>
                  <DateTime value={item.createdAt} timeZone={timeZone} className='text-xs text-muted-foreground' />
                </span>
              </button>
            </li>
          ))}
          {!items.length && <li className='px-3 py-10 text-center text-base text-muted-foreground'>{t('empty')}</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
