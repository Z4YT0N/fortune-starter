'use client';

import { useLocale, useMessages, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import type { TaxRate } from '@/core/documents/tax-rates';
import { submitProps, useActionForm } from '@/lib/form';
import { CURRENCIES } from '@/lib/money';
import { CustomerPicker } from '@/modules/invoicing/components/editor/customer-picker';
import { LinesEditor } from '@/modules/invoicing/components/editor/lines-editor';
import { saveQuotation } from '../actions';
import { quotationInput, type QuotationFormValues } from '../input';

export function QuotationForm({
  id,
  version,
  values,
  customer,
  taxRates,
  baseCurrency,
  bilingual,
  canCreateCustomer
}: {
  id?: string;
  version?: string;
  values: QuotationFormValues;
  customer: { id: string; name: string; nameEn?: string | null } | null;
  taxRates: TaxRate[];
  baseCurrency: string;
  bilingual: boolean;
  canCreateCustomer: boolean;
}) {
  const t = useTranslations('quotations');
  const docs = useTranslations('documents');
  const common = useTranslations('common');
  const locale = useLocale();
  const { catalog } = useMessages();
  const router = useRouter();
  const form = useActionForm({
    schema: quotationInput,
    defaultValues: values,
    action: (input) => saveQuotation({ id, version, values: input }),
    onSuccess: (saved) => {
      toast.success(t('saved'));
      router.push(`/quotations/${saved.id}`);
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <Panel>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4'>
          <div className='sm:col-span-2'>
            <form.AppField name='customerId'>{() => <CustomerPicker initial={customer} canCreate={canCreateCustomer} />}</form.AppField>
          </div>
          <form.AppField name='issueDate'>{(field) => <field.DayField label={t('fields.issueDate')} required />}</form.AppField>
          <form.AppField name='validUntil'>{(field) => <field.DayField label={t('fields.validUntil')} required />}</form.AppField>
          <form.AppField name='reference'>{(field) => <field.TextField label={docs('reference')} />}</form.AppField>
          <form.AppField name='currency'>
            {(field) => (
              <field.SelectField label={docs('currency')} options={[...new Set([baseCurrency, ...CURRENCIES])].map((value) => ({ value, label: value }))} />
            )}
          </form.AppField>
        </div>
      </Panel>
      <LinesEditor form={form as never} taxRates={taxRates} baseCurrency={values.currency} bilingual={bilingual || locale === 'en'} units={catalog.units} />
      <Panel>
        <div className='grid gap-4 md:grid-cols-2'>
          <form.AppField name='notes'>{(field) => <field.TextareaField label={docs('notes')} rows={3} />}</form.AppField>
          <form.AppField name='terms'>{(field) => <field.TextareaField label={docs('terms')} rows={3} />}</form.AppField>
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
