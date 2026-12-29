'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { AddressFields } from '@/components/forms/address-fields';
import { Panel } from '@/components/page';
import { saveOrganisation } from '@/core/organisations/actions';
import { organisationInput, type OrganisationFormValues } from '@/core/organisations/input';
import { submitProps, useActionForm } from '@/lib/form';

export function OrganisationForm({ values }: { values: OrganisationFormValues }) {
  const t = useTranslations('settings');
  const fields = useTranslations('partyFields');
  const common = useTranslations('common');
  const form = useActionForm({ schema: organisationInput, defaultValues: values, action: saveOrganisation, onSuccess: () => toast.success(common('saved')) });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <Panel title={t('identity')}>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-2'>
          <form.AppField name='name'>{(field) => <field.TextField label={fields('name')} required />}</form.AppField>
          <form.AppField name='nameEn'>{(field) => <field.TextField label={fields('nameEn')} />}</form.AppField>
          <form.AppField name='vatNumber'>{(field) => <field.TextField ltr inputMode='numeric' label={fields('vatNumber')} />}</form.AppField>
          <form.AppField name='crNumber'>{(field) => <field.TextField ltr inputMode='numeric' label={fields('crNumber')} />}</form.AppField>
        </div>
      </Panel>
      <Panel title={t('address')}>
        <AddressFields form={form as never} />
      </Panel>
      <Panel title={t('contact')}>
        <div className='grid gap-x-4 gap-y-3 sm:grid-cols-3'>
          <form.AppField name='phone'>{(field) => <field.TextField ltr type='tel' label={fields('phone')} />}</form.AppField>
          <form.AppField name='email'>{(field) => <field.TextField ltr type='email' label={fields('email')} />}</form.AppField>
          <form.AppField name='website'>{(field) => <field.TextField ltr label={fields('website')} />}</form.AppField>
        </div>
      </Panel>
      <form.AppForm>
        <form.SubmitButton>{common('save')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
