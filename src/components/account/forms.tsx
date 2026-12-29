'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Facts, Panel } from '@/components/page';
import { Ltr } from '@/components/values';
import { saveProfile } from '@/core/auth/account';
import { authClient } from '@/core/auth/client';
import { toResult } from '@/core/auth/errors';
import { submitProps, useActionForm } from '@/lib/form';
import { password, text, z } from '@/lib/validation';

export function ProfileForm({ name, email, role }: { name: string; email: string; role: string }) {
  const t = useTranslations('account');
  const common = useTranslations('common');
  const auth = useTranslations('auth');
  const form = useActionForm({
    schema: z.object({ name: text(100) }),
    defaultValues: { name },
    action: saveProfile,
    onSuccess: () => toast.success(common('saved'))
  });
  return (
    <Panel title={t('profile')}>
      <form {...submitProps(form)} className='flex flex-wrap items-end gap-3'>
        <div className='w-full sm:w-72'>
          <form.AppField name='name'>{(field) => <field.TextField label={t('name')} required autoComplete='name' />}</form.AppField>
        </div>
        <form.AppForm>
          <form.SubmitButton>{common('save')}</form.SubmitButton>
        </form.AppForm>
      </form>
      <Facts
        className='mt-4 border-t pt-4'
        items={[
          { label: auth('email'), value: <Ltr>{email}</Ltr> },
          { label: t('role'), value: role }
        ]}
      />
    </Panel>
  );
}

const passwordInput = z
  .object({ current: z.string().min(1, 'required'), next: password(), confirm: z.string() })
  .refine((value) => value.next === value.confirm, { path: ['confirm'], message: 'password_mismatch' });

export function PasswordForm() {
  const t = useTranslations('account');
  const auth = useTranslations('auth');
  const router = useRouter();
  const form = useActionForm({
    schema: passwordInput,
    defaultValues: { current: '', next: '', confirm: '' },
    action: async (values) =>
      toResult((await authClient.changePassword({ currentPassword: values.current, newPassword: values.next, revokeOtherSessions: true })).error),
    onSuccess: () => {
      toast.success(t('passwordChanged'));
      form.reset();
      router.refresh();
    }
  });
  return (
    <Panel title={t('changePassword')}>
      <form {...submitProps(form)} className='space-y-4'>
        <div className='grid items-start gap-x-4 gap-y-3 sm:grid-cols-3'>
          <form.AppField name='current'>{(field) => <field.PasswordField label={t('currentPassword')} autoComplete='current-password' />}</form.AppField>
          <form.AppField name='next'>
            {(field) => <field.PasswordField label={auth('newPassword')} description={auth('passwordHint')} autoComplete='new-password' />}
          </form.AppField>
          <form.AppField name='confirm'>{(field) => <field.PasswordField label={auth('confirmPassword')} autoComplete='new-password' />}</form.AppField>
        </div>
        <form.AppForm>
          <form.SubmitButton>{t('changePassword')}</form.SubmitButton>
        </form.AppForm>
      </form>
    </Panel>
  );
}
