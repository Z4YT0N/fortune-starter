import { IconChevronRight } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Heading of a page: where you came from, what it is, what you can do. */
export function PageHeader({
  title,
  back,
  meta,
  children
}: {
  title: ReactNode;
  back?: { href: string; label: string };
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className='mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3'>
      <div className='min-w-0'>
        {back && (
          <Link href={back.href} className='mb-0.5 inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground'>
            <IconChevronRight className='size-3.5 ltr:rotate-180' />
            {back.label}
          </Link>
        )}
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
          <h1 className='text-2xl font-semibold'>{title}</h1>
          {meta}
        </div>
      </div>
      {children && <div className='flex flex-wrap items-center gap-2'>{children}</div>}
    </header>
  );
}

/** A white surface with an optional heading. Panels hold data; they are not decoration. */
export function Panel({
  title,
  actions,
  children,
  className,
  flush
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** No padding: for tables that reach the edges. */
  flush?: boolean;
}) {
  return (
    <section className={cn('rounded-lg border bg-card', className)}>
      {title && (
        <div className='flex min-h-11 items-center justify-between gap-3 border-b px-4 py-1.5'>
          <h2 className='font-semibold'>{title}</h2>
          {actions && <div className='flex items-center gap-2'>{actions}</div>}
        </div>
      )}
      <div className={flush ? undefined : 'p-4'}>{children}</div>
    </section>
  );
}

/** Label and value pairs. Empty values are left out. */
export function Facts({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3', className)}>
      {items
        .filter((item) => item.value !== null && item.value !== undefined && item.value !== '')
        .map((item) => (
          <div key={item.label} className='min-w-0'>
            <dt className='text-sm text-muted-foreground'>{item.label}</dt>
            <dd className='break-words'>{item.value}</dd>
          </div>
        ))}
    </dl>
  );
}
