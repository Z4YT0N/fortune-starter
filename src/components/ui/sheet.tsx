'use client';

import * as React from 'react';
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog';
import { IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

const SIDES = {
  start: 'inset-y-0 start-0 h-full w-72 max-w-[85vw] border-e data-ending-style:-translate-x-8 data-starting-style:-translate-x-8 rtl:data-ending-style:translate-x-8 rtl:data-starting-style:translate-x-8',
  end: 'inset-y-0 end-0 h-full w-full max-w-lg border-s data-ending-style:translate-x-8 data-starting-style:translate-x-8 rtl:data-ending-style:-translate-x-8 rtl:data-starting-style:-translate-x-8',
  bottom: 'inset-x-0 bottom-0 max-h-[85svh] rounded-t-xl border-t data-ending-style:translate-y-8 data-starting-style:translate-y-8'
};

function SheetContent({
  className,
  children,
  side = 'end',
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & { side?: keyof typeof SIDES; showCloseButton?: boolean }) {
  const t = useTranslations('common');
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Backdrop className='fixed inset-0 z-50 bg-black/35 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0' />
      <SheetPrimitive.Popup
        data-slot='sheet-content'
        className={cn(
          'fixed z-50 flex flex-col bg-popover text-popover-foreground shadow-lg outline-none transition duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0',
          SIDES[side],
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close render={<Button variant='ghost' size='icon-sm' className='absolute end-3 top-3' />}>
            <IconX />
            <span className='sr-only'>{t('close')}</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  );
}

const SheetHeader = ({ className, ...props }: React.ComponentProps<'div'>) => (
  <div className={cn('border-b px-5 py-3.5 pe-12', className)} {...props} />
);
const SheetBody = ({ className, ...props }: React.ComponentProps<'div'>) => (
  <div className={cn('min-h-0 flex-1 overflow-y-auto p-5', className)} {...props} />
);
const SheetFooter = ({ className, ...props }: React.ComponentProps<'div'>) => (
  <div className={cn('flex items-center justify-end gap-2 border-t px-5 py-3', className)} {...props} />
);
const SheetTitle = ({ className, ...props }: SheetPrimitive.Title.Props) => (
  <SheetPrimitive.Title className={cn('text-lg font-semibold', className)} {...props} />
);

export { Sheet, SheetBody, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger };
