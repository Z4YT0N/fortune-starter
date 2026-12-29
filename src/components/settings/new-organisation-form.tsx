'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { createOrganisation } from '@/core/organisations/actions';
import { submitProps, useActionForm } from '@/lib/form';
import { optionalText, text, z } from '@/lib/validation';

const schema = z.object({ name: text(120), nameEn: optionalText(120) });

export function NewOrganisationForm() {
  const t = useTranslations('organisations');
  const fields = useTranslations('partyFields');
  const router = useRouter();
  const form = useActionForm({
    schema,
    defaultValues: { name: '', nameEn: '' as string | null | undefined },
    action: createOrganisation,
    onSuccess: () => router.push('/settings/organisation')
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <form.AppField name='name'>{(field) => <field.TextField label={fields('name')} required autoFocus />}</form.AppField>
      <form.AppField name='nameEn'>{(field) => <field.TextField label={fields('nameEn')} />}</form.AppField>
      <form.AppForm>
        <form.SubmitButton>{t('create')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
