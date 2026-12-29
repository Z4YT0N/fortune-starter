import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const COLORS = {
  settled: 'bg-settled',
  credited: 'bg-credited',
  waiting: 'bg-waiting',
  late1: 'bg-late-1',
  late2: 'bg-late-2',
  late3: 'bg-late-3'
};

export type StripPart = { key: string; color: keyof typeof COLORS; amount: number; label: string; value: ReactNode; href?: string };

/**
 * One amount, split into what became of it: paid, credited, waiting, late. The same bar tells the story of
 * an invoice, a customer and the whole company, so people learn to read it once.
 */
export function MoneyStrip({ parts, className, size = 'md' }: { parts: StripPart[]; className?: string; size?: 'md' | 'lg' }) {
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  const visible = parts.filter((part) => part.amount > 0);
  return (
    <div className={className}>
      <div className={cn('flex gap-0.5 overflow-hidden rounded-sm bg-muted', size === 'lg' ? 'h-5' : 'h-2.5')} aria-hidden>
        {visible.map((part) => (
          <div
            key={part.key}
            className={cn('min-w-1', COLORS[part.color])}
            style={{ width: `${(part.amount / total) * 100}%` }}
          />
        ))}
      </div>
      <dl className='mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap'>
        {parts.map((part) => (
          <div key={part.key} className='min-w-28'>
            <dt className='flex items-center gap-1.5 text-sm text-muted-foreground'>
              <span className={cn('size-2 rounded-[2px]', COLORS[part.color])} aria-hidden />
              {part.label}
            </dt>
            <dd className={cn('font-medium', size === 'lg' && 'text-lg')}>{part.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
