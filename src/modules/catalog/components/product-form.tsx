'use client';

import { useLocale, useMessages, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import type { TaxRate } from '@/core/documents/tax-rates';
import { submitProps, useActionForm } from '@/lib/form';
import { currencyLabel, trimDecimal } from '@/lib/money';
import { localName } from '@/lib/text';
import { createProduct, updateProduct } from '../actions';
import { productInput } from '../input';
import type { products } from '../schema';

type Values = z.input<typeof productInput>;

export function ProductForm({ product, taxRates, currency }: { product?: typeof products.$inferSelect; taxRates: TaxRate[]; currency: string }) {
  const t = useTranslations('catalog');
  const common = useTranslations('common');
  const locale = useLocale();
  const { catalog } = useMessages();
  const router = useRouter();
  const defaultValues: Values = {
    kind: product?.kind ?? 'product',
    name: product?.name ?? '',
    nameEn: product?.nameEn ?? '',
    sku: product?.sku ?? '',
    description: product?.description ?? '',
    unit: product?.unit ?? catalog.units[0],
    unitPrice: product ? trimDecimal(product.unitPrice) : '',
    taxRateId: product?.taxRateId ?? taxRates[0]?.id ?? ''
  };
  const form = useActionForm({
    schema: productInput,
    defaultValues,
    action: (values) => (product ? updateProduct({ id: product.id, values }) : createProduct(values)),
    onSuccess: () => {
      toast.success(product ? common('saved') : t('created'));
      router.push('/products');
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <Panel>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3'>
          <form.AppField name='kind'>
            {(field) => (
              <field.SelectField label={t('fields.kind')} options={(['product', 'service'] as const).map((value) => ({ value, label: t(`kinds.${value}`) }))} />
            )}
          </form.AppField>
          <form.AppField name='name'>{(field) => <field.TextField label={t('fields.name')} required autoFocus={!product} />}</form.AppField>
          <form.AppField name='nameEn'>{(field) => <field.TextField label={t('fields.nameEn')} />}</form.AppField>
          <form.AppField name='sku'>{(field) => <field.TextField ltr label={t('fields.sku')} />}</form.AppField>
          <form.AppField name='unit'>
            {(field) => (
              <>
                <field.TextField label={t('fields.unit')} required list='units' />
                <datalist id='units'>
                  {catalog.units.map((unit) => (
                    <option key={unit} value={unit} />
                  ))}
                </datalist>
              </>
            )}
          </form.AppField>
          <form.AppField name='unitPrice'>
            {(field) => <field.NumberField label={`${t('fields.unitPrice')} (${currencyLabel(currency, locale)})`} required />}
          </form.AppField>
          <form.AppField name='taxRateId'>
            {(field) => <field.SelectField label={t('fields.tax')} options={taxRates.map((rate) => ({ value: rate.id, label: localName(rate, locale) }))} />}
          </form.AppField>
          <div className='sm:col-span-2'>
            <form.AppField name='description'>{(field) => <field.TextareaField label={t('fields.description')} rows={2} />}</form.AppField>
          </div>
        </div>
      </Panel>
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='outline' onClick={() => router.back()}>
          {common('cancel')}
        </Button>
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
