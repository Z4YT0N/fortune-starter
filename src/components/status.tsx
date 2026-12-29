import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  neutral: 'text-muted-foreground',
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive'
};
export type Tone = keyof typeof TONES;

/** One word with a dot. The word carries the meaning; the colour only helps to scan a column. */
export const Status = ({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap', TONES[tone], className)}>
    <span className='size-1.5 rounded-full bg-current' aria-hidden />
    {children}
  </span>
);
