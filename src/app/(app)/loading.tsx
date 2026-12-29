import { Skeleton } from '@/components/ui/skeleton';

/** Shown while a page reads its data. Shaped like most pages: a heading, then a table. */
export default function Loading() {
  return (
    <div aria-busy='true'>
      <div className='mb-5 flex items-end justify-between'>
        <Skeleton className='h-8 w-44' />
        <Skeleton className='h-8 w-28' />
      </div>
      <div className='rounded-lg border bg-card p-4'>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className='my-3 h-5' style={{ width: `${95 - ((index * 17) % 40)}%` }} />
        ))}
      </div>
    </div>
  );
}
