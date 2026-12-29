'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Ltr } from '@/components/values';
import type { Numbering } from '@/core/documents/numbering';
import { saveNumbering } from '@/core/documents/settings-actions';
import { submitProps, useActionForm } from '@/lib/form';
import { z } from '@/lib/validation';

const schema = z.object({
  prefix: z.string().regex(/^[A-Za-z0-9-]{0,10}$/, 'prefix'),
  withYear: z.boolean(),
  padding: z.string().regex(/^([1-9]|10)$/, 'number')
});

export function NumberingForm({ numbering, year }: { numbering: Numbering; year: string }) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const kind = t(`kinds.${numbering.kind as 'invoice'}`);
  const form = useActionForm({
    schema,
    defaultValues: { prefix: numbering.prefix, withYear: numbering.withYear, padding: String(numbering.padding) },
    action: (values) => saveNumbering({ ...values, kind: numbering.kind, padding: Number(values.padding) }),
    onSuccess: () => toast.success(common('saved'))
  });
  return (
    <form {...submitProps(form)} aria-label={kind}>
      <div className='mb-2 flex flex-wrap items-baseline justify-between gap-x-4'>
        <h3 className='font-medium'>{kind}</h3>
        <form.Subscribe selector={(state) => state.values}>
          {(values) => (
            <p className='text-sm text-muted-foreground'>
              {t('example')}{' '}
              <Ltr className='font-medium text-foreground'>
                {values.prefix}
                {values.withYear && `${year}-`}
                {String(numbering.lastNumber + 1).padStart(Number(values.padding) || 1, '0')}
              </Ltr>
            </p>
          )}
        </form.Subscribe>
      </div>
      <div className='flex flex-wrap items-end gap-4'>
        <div className='w-32'>
          <form.AppField name='prefix'>{(field) => <field.TextField ltr label={t('prefix')} />}</form.AppField>
        </div>
        <div className='w-28'>
          <form.AppField name='padding'>{(field) => <field.NumberField label={t('padding')} />}</form.AppField>
        </div>
        <div className='flex h-8 items-center'>
          <form.AppField name='withYear'>{(field) => <field.SwitchField label={t('withYear')} />}</form.AppField>
        </div>
        <form.Subscribe selector={(state) => state.isDirty}>
          {(dirty) =>
            dirty && (
              <form.AppForm>
                <form.SubmitButton>{common('save')}</form.SubmitButton>
              </form.AppForm>
            )
          }
        </form.Subscribe>
      </div>
    </form>
  );
}
