'use client';

import { useTranslations } from 'next-intl';
import { withForm } from '@/lib/form';

export const COUNTRIES = ['SA', 'AE', 'KW', 'BH', 'OM', 'QA', 'EG', 'JO'] as const;

export const emptyAddress = {
  buildingNo: '' as string | null | undefined,
  street: '' as string | null | undefined,
  district: '' as string | null | undefined,
  city: '' as string | null | undefined,
  postalCode: '' as string | null | undefined,
  country: 'SA'
};

/** The Saudi national address, in the order it is written. Used for customers and for the organisation. */
export const AddressFields = withForm({
  defaultValues: emptyAddress,
  render: function Render({ form }) {
    const t = useTranslations('partyFields');
    const countries = useTranslations('countries');
    return (
      <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3'>
        <form.AppField name='buildingNo'>{(field) => <field.TextField ltr inputMode='numeric' label={t('buildingNo')} />}</form.AppField>
        <form.AppField name='street'>{(field) => <field.TextField label={t('street')} />}</form.AppField>
        <form.AppField name='district'>{(field) => <field.TextField label={t('district')} />}</form.AppField>
        <form.AppField name='city'>{(field) => <field.TextField label={t('city')} />}</form.AppField>
        <form.AppField name='postalCode'>{(field) => <field.TextField ltr inputMode='numeric' label={t('postalCode')} />}</form.AppField>
        <form.AppField name='country'>
          {(field) => <field.SelectField label={t('country')} options={COUNTRIES.map((code) => ({ value: code, label: countries(code) }))} />}
        </form.AppField>
      </div>
    );
  }
});
