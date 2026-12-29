'use client';

import { IconDotsVertical } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Ltr } from '@/components/values';
import { archiveTaxRate, saveTaxRate, setDefaultTaxRate } from '@/core/documents/actions';
import { TAX_CATEGORIES, TAX_REASONS, taxRateInput } from '@/core/documents/tax-input';
import type { TaxRate } from '@/core/documents/tax-rates';
import { useAction } from '@/hooks/use-action';
import { submitProps, useActionForm } from '@/lib/form';
import { trimDecimal } from '@/lib/money';
import { localName } from '@/lib/text';

export function TaxRates({ rates }: { rates: TaxRate[] }) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const locale = useLocale();
  const [editing, setEditing] = useState<TaxRate | 'new' | null>(null);
  const makeDefault = useAction(setDefaultTaxRate, { done: common('saved') });
  const archive = useAction(archiveTaxRate, { done: common('archived') });
  return (
    <Panel
      flush
      title={t('taxes')}
      actions={
        <Button variant='outline' size='sm' onClick={() => setEditing('new')}>
          {t('newTax')}
        </Button>
      }
    >
      <ul>
        {rates.map((rate) => (
          <li key={rate.id} className='flex items-center gap-4 border-b px-4 py-2 last:border-0'>
            <div className='min-w-0 flex-1'>
              <p className='font-medium'>{localName(rate, locale)}</p>
              <p className='text-sm text-muted-foreground'>
                {t(`taxCategories.${rate.category}`)}
                {rate.reasonCode && (
                  <>
                    {common('comma')}
                    <Ltr>{rate.reasonCode}</Ltr>
                  </>
                )}
              </p>
            </div>
            {rate.isDefault && <span className='text-sm text-muted-foreground'>{t('taxDefault')}</span>}
            <Ltr className='w-14 text-right'>{trimDecimal(rate.rate)}%</Ltr>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant='ghost' size='icon' aria-label={`${common('more')}: ${localName(rate, locale)}`} />}>
                <IconDotsVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-44'>
                <DropdownMenuItem onClick={() => setEditing(rate)}>{common('edit')}</DropdownMenuItem>
                {!rate.isDefault && (
                  <>
                    <DropdownMenuItem onClick={() => makeDefault.run({ id: rate.id })}>{t('makeDefault')}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => archive.run({ id: rate.id })}>{common('archive')}</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className='max-w-md'>
          <SheetHeader>
            <SheetTitle>{editing && editing !== 'new' ? localName(editing, locale) : t('newTax')}</SheetTitle>
          </SheetHeader>
          <SheetBody>{editing && <TaxRateForm rate={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}</SheetBody>
        </SheetContent>
      </Sheet>
    </Panel>
  );
}

function TaxRateForm({ rate, onDone }: { rate?: TaxRate; onDone: () => void }) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const form = useActionForm({
    schema: taxRateInput,
    defaultValues: {
      name: rate?.name ?? '',
      nameEn: (rate?.nameEn ?? '') as string | null | undefined,
      category: rate?.category ?? ('S' as const),
      rate: trimDecimal(rate?.rate ?? '15'),
      reasonCode: (rate?.reasonCode ?? '') as string | null | undefined,
      reason: (rate?.reason ?? '') as string | null | undefined,
      reasonEn: (rate?.reasonEn ?? '') as string | null | undefined
    },
    action: (values) => saveTaxRate({ id: rate?.id, values }),
    onSuccess: () => {
      toast.success(common('saved'));
      onDone();
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <form.AppField name='name'>{(field) => <field.TextField label={t('taxName')} required autoFocus />}</form.AppField>
      <form.AppField name='nameEn'>{(field) => <field.TextField label={t('taxNameEn')} />}</form.AppField>
      <form.AppField
        name='category'
        listeners={{
          // Only the standard category has a rate, and a reason belongs to one category.
          onChange: ({ value }) => {
            form.setFieldValue('rate', value === 'S' ? '15' : '0');
            form.setFieldValue('reasonCode', '');
          }
        }}
      >
        {(field) => <field.SelectField label={t('taxCategory')} options={TAX_CATEGORIES.map((value) => ({ value, label: t(`taxCategories.${value}`) }))} />}
      </form.AppField>
      <form.Subscribe selector={(state) => state.values.category}>
        {(category) =>
          category === 'S' ? (
            <form.AppField name='rate'>{(field) => <field.NumberField label={t('taxRate')} required />}</form.AppField>
          ) : (
            <>
              <form.AppField name='reasonCode'>
                {(field) => <field.SelectField label={t('taxReasonCode')} options={TAX_REASONS[category].map((value) => ({ value, label: value }))} required />}
              </form.AppField>
              <form.AppField name='reason'>{(field) => <field.TextField label={t('taxReason')} required />}</form.AppField>
              <form.AppField name='reasonEn'>{(field) => <field.TextField label={t('taxReasonEn')} />}</form.AppField>
            </>
          )
        }
      </form.Subscribe>
      <form.AppForm>
        <form.SubmitButton className='w-full'>{common('save')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
