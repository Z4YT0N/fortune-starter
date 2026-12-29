import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ChartColumn = { key: string; label: string; value: number; tooltip: ReactNode; /** The tooltip in words. */ name: string };

/** Round steps (1, 2, 2.5, 5 and their tens) that cover the values, zero included. */
export function chartTicks(values: number[], count = 4): number[] {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  if (max === min) return [0];
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((size) => size >= rough)!;
  const ticks: number[] = [];
  for (let index = Math.floor(min / step); index <= Math.ceil(max / step); index++) ticks.push(index * step);
  return ticks;
}

/**
 * One series over time, as columns. Plain HTML: it renders on the server, follows the reading direction
 * and prints. The amounts are also in the table of the report, so nothing depends on hovering.
 */
export function ColumnChart({
  columns,
  formatTick,
  label,
  className
}: {
  columns: ChartColumn[];
  formatTick: (value: number) => string;
  /** What the chart shows, for screen readers. */
  label: string;
  className?: string;
}) {
  const ticks = chartTicks(columns.map((column) => column.value));
  const low = ticks[0];
  const span = ticks[ticks.length - 1] - low || 1;
  const at = (value: number) => ((value - low) / span) * 100;
  // Room for the month under each column; on a phone only every other one fits.
  const sparse = columns.length > 6;
  return (
    <figure className={className} aria-label={label}>
      <div className='flex gap-2'>
        <div className='relative h-44 w-12 shrink-0 text-xs text-muted-foreground sm:w-14' aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} className='absolute end-0 translate-y-1/2 whitespace-nowrap' style={{ bottom: `${at(tick)}%` }}>
              {formatTick(tick)}
            </span>
          ))}
        </div>
        <div className='relative h-44 min-w-0 flex-1'>
          {ticks.map((tick) => (
            <div
              key={tick}
              className={cn('absolute inset-x-0 border-t', tick === 0 ? 'border-input' : 'border-border/70')}
              style={{ bottom: `${at(tick)}%` }}
              aria-hidden
            />
          ))}
          <ul className='absolute inset-0 flex'>
            {columns.map((column, index) => (
              <li key={column.key} className='h-full min-w-0 flex-1'>
                <button type='button' aria-label={column.name} className='group relative flex size-full justify-center outline-none'>
                  <span
                    className={cn(
                      'absolute w-3/5 max-w-6 bg-settled group-hover:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-ring',
                      column.value < 0 ? 'rounded-b' : 'rounded-t'
                    )}
                    style={{ bottom: `${at(Math.min(0, column.value))}%`, height: `${(Math.abs(column.value) / span) * 100}%` }}
                  />
                  <span
                    className={cn(
                      'pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md border bg-popover px-2.5 py-1.5 text-sm whitespace-nowrap shadow-md group-hover:block group-focus-visible:block',
                      // Near an edge the box opens towards the middle.
                      index < columns.length / 3
                        ? 'start-0'
                        : index >= (columns.length * 2) / 3
                          ? 'end-0'
                          : 'start-1/2 ltr:-translate-x-1/2 rtl:translate-x-1/2'
                    )}
                  >
                    {column.tooltip}
                  </span>
                  <span
                    className={cn('absolute top-full mt-1.5 text-xs whitespace-nowrap text-muted-foreground', sparse && index % 2 === 0 && 'max-sm:hidden')}
                  >
                    {column.label}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className='h-6' aria-hidden />
    </figure>
  );
}
