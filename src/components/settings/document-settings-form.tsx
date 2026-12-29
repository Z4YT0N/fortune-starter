'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import type { DocumentSettings } from '@/core/documents/settings';
import { saveDocumentSettings } from '@/core/documents/settings-actions';
import { submitProps, useActionForm } from '@/lib/form';
import { z } from '@/lib/validation';

const schema = z.object({
  language: z.enum(['ar', 'bilingual']),
  bankName: z.string().max(200),
  accountName: z.string().max(200),
  iban: z.string().max(200),
  footer: z.string().max(500)
});

export function DocumentSettingsForm({ values }: { values: DocumentSettings }) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const form = useActionForm({ schema, defaultValues: values, action: saveDocumentSettings, onSuccess: () => toast.success(common('saved')) });
  return (
    <Panel title={t('printed')}>
      <form {...submitProps(form)} className='grid gap-x-4 gap-y-3 sm:grid-cols-2'>
        <form.AppField name='language'>
          {(field) => (
            <field.SelectField label={t('language')} options={(['ar', 'bilingual'] as const).map((value) => ({ value, label: t(`languages.${value}`) }))} />
          )}
        </form.AppField>
        <form.AppField name='bankName'>{(field) => <field.TextField label={t('bankName')} />}</form.AppField>
        <form.AppField name='accountName'>{(field) => <field.TextField label={t('accountName')} />}</form.AppField>
        <form.AppField name='iban'>{(field) => <field.TextField ltr label={t('iban')} />}</form.AppField>
        <div className='sm:col-span-2'>
          <form.AppField name='footer'>{(field) => <field.TextareaField label={t('footer')} rows={2} />}</form.AppField>
        </div>
        <div>
          <form.AppForm>
            <form.SubmitButton>{common('save')}</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </Panel>
  );
}
