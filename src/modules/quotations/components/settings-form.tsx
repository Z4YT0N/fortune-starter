'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { submitProps, useActionForm } from '@/lib/form';
import { z } from '@/lib/validation';
import { saveQuotationSettings } from '../actions';
import type { QuotationSettings } from '../settings';

const schema = z.object({
  validityDays: z
    .string()
    .regex(/^\d{1,3}$/, 'number')
    .refine((value) => Number(value) >= 1 && Number(value) <= 365, 'too_high'),
  terms: z.string().max(4000)
});

export function QuotationSettingsForm({ values }: { values: QuotationSettings }) {
  const t = useTranslations('quotations.settings');
  const common = useTranslations('common');
  const form = useActionForm({
    schema,
    defaultValues: { ...values, validityDays: String(values.validityDays) },
    action: (input) => saveQuotationSettings({ ...input, validityDays: Number(input.validityDays) }),
    onSuccess: () => toast.success(common('saved'))
  });
  return (
    <Panel title={t('title')}>
      <form {...submitProps(form)} className='space-y-4'>
        <div className='grid gap-4 sm:grid-cols-3'>
          <form.AppField name='validityDays'>{(field) => <field.NumberField label={t('validityDays')} />}</form.AppField>
        </div>
        <form.AppField name='terms'>{(field) => <field.TextareaField label={t('terms')} rows={3} />}</form.AppField>
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </form>
    </Panel>
  );
}
