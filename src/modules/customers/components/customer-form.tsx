'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { z } from 'zod';
import { AddressFields } from '@/components/forms/address-fields';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import { submitProps, useActionForm } from '@/lib/form';
import { createCustomer, updateCustomer } from '../actions';
import { customerInput, ID_SCHEMES } from '../input';
import type { Customer } from '../queries';

type Values = z.input<typeof customerInput>;

export const blankCustomer: Values = {
  type: 'business',
  name: '',
  nameEn: '',
  email: '',
  phone: '',
  vatNumber: '',
  idScheme: 'CRN',
  idNumber: '',
  buildingNo: '',
  street: '',
  district: '',
  city: '',
  postalCode: '',
  country: 'SA',
  notes: ''
};

/** One form for adding and editing. With `onDone` it can live in a side sheet of another page. */
export function CustomerForm({
  customer,
  initialName,
  onDone
}: {
  customer?: Customer;
  initialName?: string;
  onDone?: (customer: { id: string; name: string }) => void;
}) {
  const t = useTranslations('customers');
  const common = useTranslations('common');
  const router = useRouter();
  const form = useActionForm({
    schema: customerInput,
    defaultValues: customer
      ? (Object.fromEntries(Object.keys(blankCustomer).map((key) => [key, customer[key as keyof Customer] ?? (key === 'idScheme' ? 'CRN' : '')])) as Values)
      : { ...blankCustomer, name: initialName ?? '' },
    action: (values) => (customer ? updateCustomer({ id: customer.id, values }) : createCustomer(values)),
    onSuccess: (saved) => {
      toast.success(customer ? common('saved') : t('created'));
      if (onDone) onDone(saved);
      else router.push(`/customers/${saved.id}`);
    }
  });

  return (
    <form {...submitProps(form)} className='space-y-4'>
      <Panel title={t('sections.main')}>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3'>
          <form.AppField name='type'>
            {(field) => (
              <field.SelectField
                label={t('fields.type')}
                description={t(`typeHint.${field.state.value}`)}
                options={(['business', 'individual'] as const).map((value) => ({ value, label: t(`types.${value}`) }))}
              />
            )}
          </form.AppField>
          <form.AppField name='name'>{(field) => <field.TextField label={t('fields.name')} required autoFocus={!customer} />}</form.AppField>
          <form.AppField name='nameEn'>{(field) => <field.TextField label={t('fields.nameEn')} />}</form.AppField>
          <form.AppField name='phone'>{(field) => <field.TextField ltr type='tel' label={t('fields.phone')} placeholder='05X XXX XXXX' />}</form.AppField>
          <form.AppField name='email'>{(field) => <field.TextField ltr type='email' label={t('fields.email')} />}</form.AppField>
        </div>
      </Panel>
      <Panel title={t('sections.tax')}>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3'>
          <form.AppField name='vatNumber'>
            {(field) => <field.TextField ltr inputMode='numeric' maxLength={15} label={t('fields.vatNumber')} description={t('taxHint')} />}
          </form.AppField>
          <form.AppField name='idScheme'>
            {(field) => <field.SelectField label={t('fields.idScheme')} options={ID_SCHEMES.map((value) => ({ value, label: t(`idSchemes.${value}`) }))} />}
          </form.AppField>
          <form.AppField name='idNumber'>{(field) => <field.TextField ltr label={t('fields.idNumber')} />}</form.AppField>
        </div>
      </Panel>
      <Panel title={t('sections.address')}>
        <AddressFields form={form as never} />
      </Panel>
      <Panel>
        <form.AppField name='notes'>{(field) => <field.TextareaField label={t('fields.notes')} rows={3} />}</form.AppField>
      </Panel>
      <div className='flex justify-end gap-2'>
        {!onDone && (
          <Button type='button' variant='outline' onClick={() => router.back()}>
            {common('cancel')}
          </Button>
        )}
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
