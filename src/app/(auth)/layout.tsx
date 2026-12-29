import { getLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LocaleLink } from '@/components/shell/locale-link';
import { Logo } from '@/components/shell/logo';

/** Sign-in and its relatives: the client's colour fills the screen, one sheet holds the form. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <div className='flex min-h-svh flex-col bg-menu text-menu-foreground'>
      <header className='mx-auto flex h-16 w-full max-w-md items-center justify-between px-4'>
        <Logo locale={locale} />
        <LocaleLink />
      </header>
      <main className='mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-[6svh] pb-10'>
        <div className='rounded-xl bg-card p-6 text-card-foreground sm:p-8'>{children}</div>
      </main>
    </div>
  );
}
