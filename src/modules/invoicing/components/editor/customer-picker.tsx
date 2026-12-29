'use client';

import { Combobox } from '@base-ui/react/combobox';
import { IconPlus, IconSelector } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Name } from '@/components/values';
import { usePicker } from '@/hooks/use-picker';
import { useFieldContext, useFieldError } from '@/lib/form-context';
import { localName } from '@/lib/text';
import { CustomerForm } from '@/modules/customers/components/customer-form';

type Item = { id: string; name: string; nameEn?: string | null; phone?: string | null; vatNumber?: string | null };

/** Finds a customer by name, phone or VAT number, or adds one without leaving the document. */
export function CustomerPicker({ initial, canCreate, disabled }: { initial: Item | null; canCreate: boolean; disabled?: boolean }) {
  const t = useTranslations('documents');
  const locale = useLocale();
  const field = useFieldContext<string>();
  const error = useFieldError();
  const [item, setItem] = useState(initial);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data = [] } = usePicker<Item>('customers', q, open);

  const choose = (next: Item | null) => {
    setItem(next);
    field.handleChange(next?.id ?? '');
  };

  return (
    <Field data-invalid={Boolean(error)} className='gap-1'>
      <Combobox.Root
        items={data}
        value={item}
        onValueChange={choose}
        open={open}
        onOpenChange={setOpen}
        onInputValueChange={setQ}
        filter={null}
        disabled={disabled}
        itemToStringLabel={(row: Item) => localName({ name: row.name, nameEn: row.nameEn }, locale)}
        isItemEqualToValue={(a: Item, b: Item) => a.id === b.id}
      >
        <FieldLabel>
          {t('customer')}
          <span className='text-destructive'>*</span>
        </FieldLabel>
        <Combobox.Trigger
          aria-label={t('customer')}
          aria-invalid={Boolean(error)}
          className='flex h-8 w-full items-center justify-between rounded-md border border-input bg-card px-2.5 text-start outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30'
        >
          {item ? (
            <Name className='truncate font-medium'>{localName({ name: item.name, nameEn: item.nameEn }, locale)}</Name>
          ) : (
            <span className='text-muted-foreground'>{t('chooseCustomer')}</span>
          )}
          <IconSelector className='size-4 shrink-0 opacity-60' />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner align='start' sideOffset={4} className='isolate z-50'>
            <Combobox.Popup className='w-(--anchor-width) min-w-72 rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10'>
              <Combobox.Input
                placeholder={t('searchCustomer')}
                dir='auto'
                className='h-10 w-full border-b bg-transparent px-3 outline-none placeholder:text-muted-foreground rtl:text-right'
              />
              <Combobox.Empty className='px-3 py-4 text-center text-muted-foreground empty:hidden'>{t('noResults')}</Combobox.Empty>
              <Combobox.List className='max-h-72 overflow-y-auto p-1 empty:p-0'>
                {(row: Item) => (
                  <Combobox.Item
                    key={row.id}
                    value={row}
                    className='flex cursor-default items-center gap-3 rounded-sm px-2 py-1.5 outline-none data-highlighted:bg-accent'
                  >
                    <Name className='truncate'>{localName({ name: row.name, nameEn: row.nameEn }, locale)}</Name>
                    <bdi dir='ltr' className='ms-auto shrink-0 text-sm text-muted-foreground'>
                      {row.phone ?? row.vatNumber}
                    </bdi>
                  </Combobox.Item>
                )}
              </Combobox.List>
              {canCreate && (
                <div className='border-t p-1'>
                  <Button
                    type='button'
                    variant='ghost'
                    className='w-full justify-start'
                    onClick={() => {
                      setOpen(false);
                      setCreating(true);
                    }}
                  >
                    <IconPlus />
                    {t('newCustomer')}
                  </Button>
                </div>
              )}
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      {error && <FieldError>{error}</FieldError>}
      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent className='max-w-2xl'>
          <SheetHeader>
            <SheetTitle>{t('newCustomer')}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <CustomerForm
              initialName={q}
              onDone={(customer) => {
                choose(customer);
                setCreating(false);
              }}
            />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </Field>
  );
}
