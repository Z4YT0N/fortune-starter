'use client';

import { Autocomplete } from '@base-ui/react/autocomplete';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Name } from '@/components/values';
import { usePicker } from '@/hooks/use-picker';
import { formatPrice } from '@/lib/money';
import { localName } from '@/lib/text';
import type { ProductOption } from '@/modules/catalog/queries';

/** The item of a line: suggests products while typing, and accepts any other text as it is. */
export function ItemInput({
  value,
  onChange,
  onPick,
  invalid,
  onBlur
}: {
  value: string;
  onChange: (value: string) => void;
  onPick: (product: ProductOption) => void;
  invalid: boolean;
  onBlur: () => void;
}) {
  const t = useTranslations('documents');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { data = [] } = usePicker<ProductOption>('products', value, open);
  return (
    <Autocomplete.Root
      items={data}
      value={value}
      onValueChange={(next) => onChange(next)}
      open={open && data.length > 0}
      onOpenChange={setOpen}
      openOnInputClick
      filter={null}
      itemToStringValue={(product: ProductOption) => product.name}
    >
      <Autocomplete.Input
        render={<Input dir='auto' className='rtl:text-right' />}
        placeholder={t('searchProduct')}
        aria-label={t('item')}
        aria-invalid={invalid}
        onBlur={onBlur}
      />
      <Autocomplete.Portal>
        <Autocomplete.Positioner align='start' sideOffset={4} className='isolate z-50'>
          <Autocomplete.Popup className='w-(--anchor-width) min-w-80 rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10'>
            <Autocomplete.List className='max-h-72 overflow-y-auto p-1'>
              {(product: ProductOption) => (
                <Autocomplete.Item
                  key={product.id}
                  value={product}
                  onClick={() => onPick(product)}
                  className='flex cursor-default items-center gap-3 rounded-sm px-2 py-1.5 outline-none data-highlighted:bg-accent'
                >
                  <Name className='truncate'>{localName(product, locale)}</Name>
                  <bdi dir='ltr' className='ms-auto shrink-0 text-sm text-muted-foreground'>
                    {formatPrice(product.unitPrice)}
                  </bdi>
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
