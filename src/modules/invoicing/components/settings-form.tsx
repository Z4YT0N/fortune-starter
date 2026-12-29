'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { submitProps, useActionForm } from '@/lib/form';
import { z } from '@/lib/validation';
import { saveInvoicingSettings } from '../actions';
import type { InvoicingSettings } from '../settings';

const days = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,3}$/, 'number')
    .refine((value) => Number(value) >= min && Number(value) <= max, 'too_high');
const schema = z.object({ paymentTermDays: days(0, 365), terms: z.string().max(4000), overdueReminders: z.boolean(), reminderEveryDays: days(1, 90) });

export function InvoicingSettingsForm({ values }: { values: InvoicingSettings }) {
  const t = useTranslations('invoicing.settings');
  const common = useTranslations('common');
  const form = useActionForm({
    schema,
    defaultValues: { ...values, paymentTermDays: String(values.paymentTermDays), reminderEveryDays: String(values.reminderEveryDays) },
    action: (input) => saveInvoicingSettings({ ...input, paymentTermDays: Number(input.paymentTermDays), reminderEveryDays: Number(input.reminderEveryDays) }),
    onSuccess: () => toast.success(common('saved'))
  });
  return (
    <Panel title={t('title')}>
      <form {...submitProps(form)} className='space-y-4'>
        <div className='grid gap-4 sm:grid-cols-3'>
          <form.AppField name='paymentTermDays'>{(field) => <field.NumberField label={t('paymentTermDays')} />}</form.AppField>
        </div>
        <form.AppField name='terms'>{(field) => <field.TextareaField label={t('terms')} rows={3} />}</form.AppField>
        <form.AppField name='overdueReminders'>
          {(field) => <field.SwitchField label={t('overdueReminders')} description={t('overdueRemindersText')} />}
        </form.AppField>
        <form.Subscribe selector={(state) => state.values.overdueReminders}>
          {(on) =>
            on && (
              <div className='grid gap-4 sm:grid-cols-3'>
                <form.AppField name='reminderEveryDays'>{(field) => <field.NumberField label={t('reminderEveryDays')} />}</form.AppField>
              </div>
            )
          }
        </form.Subscribe>
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </form>
    </Panel>
  );
}
