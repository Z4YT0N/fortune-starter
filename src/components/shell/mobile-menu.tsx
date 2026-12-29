'use client';

import { IconMenu2 } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Menu } from './menu';

export function MobileMenu({ permissions, header }: { permissions: string[]; header: ReactNode }) {
  const t = useTranslations('shell');
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant='ghost' size='icon-lg' className='lg:hidden' aria-label={t('menu')} />}>
        <IconMenu2 className='size-5' />
      </SheetTrigger>
      <SheetContent side='start' showCloseButton={false} className='border-0 bg-menu text-menu-foreground'>
        <SheetTitle className='sr-only'>{t('menu')}</SheetTitle>
        <div className='flex h-14 items-center px-5'>{header}</div>
        <Menu permissions={permissions} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
