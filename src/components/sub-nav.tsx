'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

/** Links between the parts of one screen. Each part has its own address. */
export function SubNav({ items, label }: { items: { href: string; label: string }[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className='mb-4 overflow-x-auto border-b'>
      <ul className='flex gap-5'>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={path === item.href ? 'page' : undefined}
              className={cn(
                '-mb-px block border-b-2 border-transparent py-2 whitespace-nowrap text-muted-foreground hover:text-foreground',
                path === item.href && 'border-primary font-medium text-foreground'
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
