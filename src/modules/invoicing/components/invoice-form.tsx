'use client';

import { useLocale, useMessages, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import type { TaxRate } from '@/core/documents/tax-rates';
import { submitProps, useActionForm } from '@/lib/form';
import { CURRENCIES, type TaxLeft } from '@/lib/money';
import { saveInvoice } from '../actions';
import { CREDIT_REASONS, invoiceInput, type InvoiceFormValues } from '../input';
import { CustomerPicker } from '@/modules/customers/components/customer-picker';
import { LinesEditor } from './editor/lines-editor';

export type InvoiceFormProps = {
  id?: string;
  version?: string;
  values: InvoiceFormValues;
  customer: { id: string; name: string; nameEn?: string | null } | null;
  /** Set when this is a credit note: number of the invoice it corrects. */
  corrects?: string;
  /** On a credit note: what is left of that invoice. */
  left?: TaxLeft[];
  taxRates: TaxRate[];
  baseCurrency: string;
  bilingual: boolean;
  canCreateCustomer: boolean;
};

export function InvoiceForm({ id, version, values, customer, corrects, left, taxRates, baseCurrency, bilingual, canCreateCustomer }: InvoiceFormProps) {
  const t = useTranslations('invoicing');
  const docs = useTranslations('documents');
  const common = useTranslations('common');
  const locale = useLocale();
  const { catalog } = useMessages();
  const router = useRouter();
  const form = useActionForm({
    schema: invoiceInput,
    defaultValues: values,
    action: (input) => saveInvoice({ id, version, values: input }),
    onSuccess: (saved) => {
      toast.success(t('saved'));
      router.push(`/invoices/${saved.id}`);
    }
  });
  const currencies = [...new Set([baseCurrency, ...CURRENCIES])].map((value) => ({ value, label: value }));

  return (
    <form {...submitProps(form)} className='space-y-4'>
      {corrects && (
        <Panel>
          <p className='mb-3 text-muted-foreground'>{t('creditNotice', { number: corrects })}</p>
          <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2'>
            <form.AppField name='creditReasonCode'>
              {(field) => (
                <field.SelectField
                  label={t('creditReasonCode')}
                  options={CREDIT_REASONS.map((value) => ({ value, label: t(`creditReasons.${value}`) }))}
                  onChange={(value) => {
                    // The printed reason starts from the official wording and stays editable.
                    if (value && !form.getFieldValue('creditReason')) form.setFieldValue('creditReason', t(`creditReasons.${value as 'returned'}`));
                  }}
                />
              )}
            </form.AppField>
            <form.AppField name='creditReason'>{(field) => <field.TextField label={t('creditReason')} required />}</form.AppField>
          </div>
        </Panel>
      )}
      <Panel>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4'>
          <div className='sm:col-span-2'>
            <form.AppField name='customerId'>
              {() => <CustomerPicker initial={customer} canCreate={canCreateCustomer} disabled={Boolean(corrects)} />}
            </form.AppField>
          </div>
          {!corrects && (
            <form.AppField name='dueDate'>{(field) => <field.DayField label={t('fields.dueDate')} clearable placeholder={t('dates.dueHint')} />}</form.AppField>
          )}
          <form.AppField name='supplyDate'>
            {(field) => <field.DayField label={t('fields.supplyDate')} clearable placeholder={t('dates.supplyHint')} />}
          </form.AppField>
          {!corrects && (
            <>
              <form.AppField name='reference'>{(field) => <field.TextField label={docs('reference')} placeholder={docs('referenceHint')} />}</form.AppField>
              <form.AppField
                name='currency'
                // No rate is assumed: whoever chooses another currency has to enter it.
                listeners={{ onChange: ({ value }) => form.setFieldValue('exchangeRate', value === baseCurrency ? '1' : '') }}
              >
                {(field) => <field.SelectField label={docs('currency')} options={currencies} />}
              </form.AppField>
              <form.Subscribe selector={(state) => state.values.currency}>
                {(currency) =>
                  currency !== baseCurrency && (
                    <form.AppField name='exchangeRate'>
                      {(field) => <field.NumberField label={docs('exchangeRate', { currency: baseCurrency })} required />}
                    </form.AppField>
                  )
                }
              </form.Subscribe>
            </>
          )}
        </div>
      </Panel>
      <LinesEditor
        form={form as never}
        taxRates={taxRates}
        baseCurrency={baseCurrency}
        bilingual={bilingual || locale === 'en'}
        units={catalog.units}
        left={left}
      />
      <Panel>
        <div className='grid gap-4 md:grid-cols-2'>
          <form.AppField name='notes'>{(field) => <field.TextareaField label={docs('notes')} rows={3} />}</form.AppField>
          {!corrects && <form.AppField name='terms'>{(field) => <field.TextareaField label={docs('terms')} rows={3} />}</form.AppField>}
        </div>
      </Panel>
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='outline' onClick={() => router.back()}>
          {common('cancel')}
        </Button>
        <form.AppForm>
          <form.SubmitButton>{docs('saveDraft')}</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
