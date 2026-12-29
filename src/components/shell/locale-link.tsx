'use client';

import { useLocale } from 'next-intl';
import { useTransition } from 'react';
import { appConfig } from '@/config/app';
import { setLocale } from '@/core/auth/preferences';

export function LocaleLink() {
  const locale = useLocale();
  const [pending, start] = useTransition();
  return appConfig.locales
    .filter((other) => other !== locale)
    .map((other) => (
      <button
        key={other}
        type='button'
        lang={other}
        disabled={pending}
        onClick={() => start(async () => void (await setLocale(other)))}
        className='rounded-md px-2 py-1 text-base hover:bg-menu-foreground/10'
      >
        {other === 'ar' ? 'العربية' : 'English'}
      </button>
    ));
}
