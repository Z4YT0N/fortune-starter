'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { useState } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/page';
import { Status } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Ltr } from '@/components/values';
import { authClient } from '@/core/auth/client';
import { toResult } from '@/core/auth/errors';
import type { ActionResult } from '@/core/context/define-action';
import { copyText } from '@/lib/clipboard';
import { submitProps, useActionForm } from '@/lib/form';
import { toWesternDigits } from '@/lib/text';
import { z } from '@/lib/validation';

type Setup = { image: string; secret: string; codes: string[] };

/** Password, then scan, then prove that the app works, then keep the backup codes. */
export function TwoFactor({ enabled }: { enabled: boolean }) {
  const t = useTranslations('account.twoFactor');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const close = () => {
    setOpen(false);
    setSetup(null);
    setConfirmed(false);
    router.refresh();
  };
  return (
    <Panel title={t('title')} actions={<Status tone={enabled ? 'success' : 'neutral'}>{t(enabled ? 'on' : 'off')}</Status>}>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='max-w-prose text-muted-foreground'>{t('text')}</p>
        <Button variant={enabled ? 'outline' : 'default'} onClick={() => setOpen(true)}>
          {t(enabled ? 'disable' : 'enable')}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmed ? t('backupTitle') : t('title')}</DialogTitle>
          </DialogHeader>
          {confirmed && setup ? (
            <BackupCodes codes={setup.codes} onDone={close} />
          ) : setup ? (
            <ConfirmCode setup={setup} onDone={() => setConfirmed(true)} />
          ) : (
            <AskPassword enabled={enabled} onSetup={setSetup} onDisabled={close} />
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function AskPassword({ enabled, onSetup, onDisabled }: { enabled: boolean; onSetup: (setup: Setup) => void; onDisabled: () => void }) {
  const t = useTranslations('account.twoFactor');
  const auth = useTranslations('auth');
  const form = useActionForm({
    schema: z.object({ password: z.string().min(1, 'required') }),
    defaultValues: { password: '' },
    action: async ({ password }): Promise<ActionResult<Setup | null>> => {
      if (enabled) return toResult((await authClient.twoFactor.disable({ password })).error);
      const { data, error } = await authClient.twoFactor.enable({ password });
      if (error || !data || !('totpURI' in data)) return toResult(error ?? {});
      const image = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 });
      return { ok: true, data: { image, secret: new URL(data.totpURI).searchParams.get('secret') ?? '', codes: data.backupCodes } };
    },
    onSuccess: (setup) => {
      if (setup) return onSetup(setup);
      toast.success(t('disabled'));
      onDisabled();
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <p className='text-muted-foreground'>{t('confirmPassword')}</p>
      <form.AppField name='password'>{(field) => <field.PasswordField label={auth('password')} autoComplete='current-password' autoFocus />}</form.AppField>
      <form.AppForm>
        <form.SubmitButton>{t(enabled ? 'disable' : 'continue')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

function ConfirmCode({ setup, onDone }: { setup: Setup; onDone: () => void }) {
  const t = useTranslations('account.twoFactor');
  const form = useActionForm({
    schema: z.object({ code: z.string().min(6, 'too_short') }),
    defaultValues: { code: '' },
    action: async ({ code }) => toResult((await authClient.twoFactor.verifyTotp({ code: toWesternDigits(code).replace(/\D/g, '') })).error),
    onSuccess: () => {
      toast.success(t('enabled'));
      onDone();
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-4'>
      <p className='text-muted-foreground'>{t('scan')}</p>
      {/* oxlint-disable-next-line nextjs/no-img-element */}
      <img src={setup.image} alt='QR' width={200} height={200} className='mx-auto rounded-md border bg-white' />
      <p className='text-sm text-muted-foreground'>
        {t('manual')} <Ltr className='font-medium break-all text-foreground select-all'>{setup.secret}</Ltr>
      </p>
      <form.AppField name='code'>
        {(field) => <field.TextField ltr label={t('code')} inputMode='numeric' autoComplete='one-time-code' maxLength={7} autoFocus />}
      </form.AppField>
      <form.AppForm>
        <form.SubmitButton>{t('enable')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('account.twoFactor');
  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground'>{t('backupText')}</p>
      <ul dir='ltr' className='grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md bg-muted p-4 text-center font-medium select-all'>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className='flex justify-end gap-2'>
        <Button
          variant='outline'
          onClick={async () => {
            if (await copyText(codes.join('\n'))) toast.success(t('copied'));
          }}
        >
          {t('copy')}
        </Button>
        <Button onClick={onDone}>{t('saved')}</Button>
      </div>
    </div>
  );
}
