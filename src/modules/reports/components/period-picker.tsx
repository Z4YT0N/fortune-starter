'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { DayPicker } from '@/components/forms/fields';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { PRESETS, presetOf, presetPeriod, type Period, type Preset } from '../period';

/** One period for the whole page, kept in the address so a report can be bookmarked or sent. */
export function PeriodPicker({ period, today }: { period: Period; today: string }) {
  const t = useTranslations('reports');
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (next: Period) => start(() => router.push(`/reports?from=${next.from}&to=${next.to}`, { scroll: false }));
  const current = presetOf(period, today) ?? 'custom';
  const items = [...PRESETS, ...(current === 'custom' ? (['custom'] as const) : [])].map((value) => ({ value, label: t(`presets.${value}`) }));
  return (
    <div className='flex flex-wrap items-center gap-2' role='group' aria-label={t('period')}>
      {pending && <Spinner className='text-muted-foreground' />}
      <Select items={items} value={current} onValueChange={(value) => value && value !== 'custom' && go(presetPeriod(value as Preset, today))}>
        <SelectTrigger className='w-44' aria-label={t('period')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <DayPicker
        className='w-36'
        aria-label={t('from')}
        value={period.from}
        onChange={(from) => from && go({ from, to: from > period.to ? from : period.to })}
      />
      <DayPicker className='w-36' aria-label={t('to')} value={period.to} onChange={(to) => to && go({ to, from: to < period.from ? to : period.from })} />
    </div>
  );
}
