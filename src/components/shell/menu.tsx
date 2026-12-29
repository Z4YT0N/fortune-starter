'use client';

import { IconHome } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { navigation } from '@/core/permissions/catalogue';
import { cn } from '@/lib/utils';

const GROUPS = ['sales', 'finance', 'admin'] as const;

/** The menu lists only what the person may open. Hiding is a courtesy: every page checks for itself. */
export function Menu({ permissions, onNavigate }: { permissions: string[]; onNavigate?: () => void }) {
  const t = useTranslations();
  const path = usePathname();
  const allowed = navigation.filter((item) => permissions.includes(item.permission));
  const link = (href: string, label: string, Icon: typeof IconHome) => {
    const active = href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-menu-foreground/80 transition-colors hover:bg-menu-foreground/10 hover:text-menu-foreground',
            active && 'bg-menu-foreground/15 font-medium text-menu-foreground'
          )}
        >
          <Icon className='size-4.5 shrink-0' stroke={1.6} />
          {label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label={t('shell.menu')} className='flex-1 overflow-y-auto px-2.5 py-2'>
      <ul>{link('/', t('overview.nav'), IconHome)}</ul>
      {GROUPS.map((group) => {
        const items = allowed.filter((item) => item.group === group);
        if (!items.length) return null;
        return (
          <div key={group} className='mt-4'>
            <h2 className='mb-1 px-2.5 text-xs text-menu-foreground/60'>{t(`shell.groups.${group}`)}</h2>
            <ul className='space-y-0.5'>{items.map((item) => link(item.href, t(item.label as 'overview.nav'), item.icon))}</ul>
          </div>
        );
      })}
    </nav>
  );
}
