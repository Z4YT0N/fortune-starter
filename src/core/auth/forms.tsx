'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { acceptInvitation } from '@/core/organisations/actions';
import { submitProps, useActionForm } from '@/lib/form';
import { toWesternDigits } from '@/lib/text';
import { email, password, text, z } from '@/lib/validation';
import type { ActionResult } from '../context/define-action';
import { authClient } from './client';

type AuthError = { code?: string; status?: number } | null | undefined;

/** The library's error codes in the form our forms understand. Unknown ones are never shown raw. */
function toResult(error: AuthError): ActionResult<null> {
  if (!error) return { ok: true, data: null };
  if (error.status === 429 || error.code === 'RATE_LIMITED') return { ok: false, error: 'rate_limited' };
  const known: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: 'wrong_credentials',
    EMAIL_NOT_VERIFIED: 'email_not_verified',
    ACCOUNT_DISABLED: 'account_disabled',
    INVALID_TOKEN: 'link_invalid',
    TOKEN_EXPIRED: 'link_invalid',
    INVALID_CODE: 'wrong_code',
    INVALID_BACKUP_CODE: 'wrong_code',
    INVALID_PASSWORD: 'wrong_password',
    ACCOUNT_TEMPORARILY_LOCKED: 'rate_limited'
  };
  return { ok: false, error: known[error.code ?? ''] ?? 'unexpected' };
}

/** Only a path inside the app: `//evil.example` and `https:` are refused. */
export const safeNext = (value: string | null | undefined) => (value && /^\/(?![/\\])/.test(value) ? value : '/');

const Heading = ({ title, text: body }: { title: string; text?: ReactNode }) => (
  <div className='mb-6'>
    <h1 className='text-2xl font-semibold'>{title}</h1>
    {body && <p className='mt-1 text-muted-foreground'>{body}</p>}
  </div>
);

export function SignInForm({ next, defaultEmail }: { next: string; defaultEmail?: string }) {
  const t = useTranslations('auth');
  const [step, setStep] = useState<'password' | 'code'>('password');
  const form = useActionForm({
    schema: z.object({ email: email(), password: z.string().min(1) }),
    defaultValues: { email: defaultEmail ?? '', password: '' },
    action: async (values) => {
      const { data, error } = await authClient.signIn.email(values);
      if (!error && data && 'twoFactorRedirect' in data) return { ok: true, data: 'code' as const };
      const result = toResult(error as AuthError);
      return result.ok ? { ok: true, data: 'done' as const } : result;
    },
    onSuccess: (result) => (result === 'code' ? setStep('code') : window.location.assign(safeNext(next)))
  });
  if (step === 'code') return <CodeForm next={next} />;
  return (
    <>
      <Heading title={t('signIn.title')} />
      <form {...submitProps(form)} className='space-y-4'>
        <form.AppField name='email'>
          {(field) => <field.TextField ltr label={t('email')} type='email' autoComplete='username' autoCapitalize='none' spellCheck={false} />}
        </form.AppField>
        <form.AppField name='password'>{(field) => <field.PasswordField label={t('password')} autoComplete='current-password' />}</form.AppField>
        <form.AppForm>
          <form.SubmitButton size='lg' className='w-full'>
            {t('signIn.submit')}
          </form.SubmitButton>
        </form.AppForm>
      </form>
      <Link href='/forgot-password' className='mt-5 inline-block text-primary hover:underline'>
        {t('signIn.forgot')}
      </Link>
    </>
  );
}

/** Second step for people with two-factor sign-in: the app's code, or a backup code. */
function CodeForm({ next }: { next: string }) {
  const t = useTranslations('auth');
  const [backup, setBackup] = useState(false);
  const form = useActionForm({
    schema: z.object({ code: text(20) }),
    defaultValues: { code: '' },
    action: async (values) => {
      const code = toWesternDigits(values.code).replace(/\s/g, '');
      const { error } = backup ? await authClient.twoFactor.verifyBackupCode({ code }) : await authClient.twoFactor.verifyTotp({ code });
      return toResult(error as AuthError);
    },
    onSuccess: () => window.location.assign(safeNext(next))
  });
  return (
    <>
      <Heading title={t('code.title')} text={t(backup ? 'code.backupText' : 'code.text')} />
      <form {...submitProps(form)} className='space-y-4' key={String(backup)}>
        <form.AppField name='code'>
          {(field) => (
            <field.TextField
              ltr
              label={t(backup ? 'code.backupLabel' : 'code.label')}
              inputMode={backup ? 'text' : 'numeric'}
              autoComplete='one-time-code'
              autoFocus
              className='text-xl tracking-widest'
            />
          )}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton size='lg' className='w-full'>
            {t('code.submit')}
          </form.SubmitButton>
        </form.AppForm>
      </form>
      <Button variant='link' className='mt-3 px-0' onClick={() => setBackup(!backup)}>
        {t(backup ? 'code.useApp' : 'code.useBackup')}
      </Button>
    </>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const [sent, setSent] = useState(false);
  const form = useActionForm({
    schema: z.object({ email: email() }),
    defaultValues: { email: '' },
    action: async (values) => toResult((await authClient.requestPasswordReset({ email: values.email })).error as AuthError),
    onSuccess: () => setSent(true)
  });
  // The same answer for every address: the form must not tell who has an account.
  if (sent) return <Heading title={t('forgot.sentTitle')} text={t('forgot.sentText')} />;
  return (
    <>
      <Heading title={t('forgot.title')} text={t('forgot.text')} />
      <form {...submitProps(form)} className='space-y-4'>
        <form.AppField name='email'>{(field) => <field.TextField ltr label={t('email')} type='email' autoComplete='username' />}</form.AppField>
        <form.AppForm>
          <form.SubmitButton size='lg' className='w-full'>
            {t('forgot.submit')}
          </form.SubmitButton>
        </form.AppForm>
      </form>
      <Link href='/sign-in' className='mt-5 inline-block text-primary hover:underline'>
        {t('backToSignIn')}
      </Link>
    </>
  );
}

const newPassword = z.object({ password: password(), confirm: z.string() }).refine((value) => value.password === value.confirm, { path: ['confirm'], message: 'password_mismatch' });

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const [done, setDone] = useState(false);
  const form = useActionForm({
    schema: newPassword,
    defaultValues: { password: '', confirm: '' },
    action: async (values) => toResult((await authClient.resetPassword({ newPassword: values.password, token })).error as AuthError),
    onSuccess: () => setDone(true)
  });
  if (done) {
    return (
      <>
        <Heading title={t('reset.doneTitle')} text={t('reset.doneText')} />
        <Link href='/sign-in' className={buttonVariants({ size: 'lg', className: 'w-full' })}>
          {t('signIn.submit')}
        </Link>
      </>
    );
  }
  return (
    <>
      <Heading title={t('reset.title')} />
      <form {...submitProps(form)} className='space-y-4'>
        <form.AppField name='password'>
          {(field) => <field.PasswordField label={t('newPassword')} description={t('passwordHint')} autoComplete='new-password' />}
        </form.AppField>
        <form.AppField name='confirm'>{(field) => <field.PasswordField label={t('confirmPassword')} autoComplete='new-password' />}</form.AppField>
        <form.AppForm>
          <form.SubmitButton size='lg' className='w-full'>
            {t('reset.submit')}
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </>
  );
}

export function VerifyEmail({ token }: { token: string }) {
  const t = useTranslations('auth');
  const [state, setState] = useState<'working' | 'done' | 'failed'>('working');
  useEffect(() => {
    void authClient.verifyEmail({ query: { token } }).then(({ error }) => setState(error ? 'failed' : 'done'));
  }, [token]);
  return (
    <>
      <Heading title={t(`verify.${state}Title`)} text={t(`verify.${state}Text`)} />
      {state !== 'working' && (
        <Link href='/sign-in' className={buttonVariants({ size: 'lg', className: 'w-full' })}>
          {t('signIn.submit')}
        </Link>
      )}
    </>
  );
}

export function AcceptInvitationForm({ token, invitation }: { token: string; invitation: { email: string; name: string; org: string } }) {
  const t = useTranslations('auth');
  const form = useActionForm({
    schema: z.object({ name: text(100), password: password() }),
    defaultValues: { name: invitation.name, password: '' },
    action: (values) => acceptInvitation({ token, ...values })
  });
  return (
    <>
      <Heading title={t('invite.title', { org: invitation.org })} text={t('invite.text')} />
      <form {...submitProps(form)} className='space-y-4'>
        <div>
          <p className='mb-1 font-medium'>{t('email')}</p>
          <Input readOnly value={invitation.email} dir='ltr' autoComplete='username' className='bg-muted rtl:text-right' aria-label={t('email')} />
        </div>
        <form.AppField name='name'>{(field) => <field.TextField label={t('invite.name')} autoComplete='name' />}</form.AppField>
        <form.AppField name='password'>
          {(field) => <field.PasswordField label={t('newPassword')} description={t('passwordHint')} autoComplete='new-password' />}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton size='lg' className='w-full'>
            {t('invite.submit')}
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </>
  );
}

/** For somebody who already has an account in this system. */
export function JoinButton({ token, org }: { token: string; org: string }) {
  const t = useTranslations('auth');
  const form = useActionForm({ schema: z.object({}), defaultValues: {}, action: () => acceptInvitation({ token }) });
  return (
    <>
      <Heading title={t('invite.title', { org })} text={t('invite.joinText')} />
      <form {...submitProps(form)}>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(loading) => (
            <LoadingButton type='submit' size='lg' className='w-full' loading={loading}>
              {t('invite.join')}
            </LoadingButton>
          )}
        </form.Subscribe>
      </form>
    </>
  );
}
