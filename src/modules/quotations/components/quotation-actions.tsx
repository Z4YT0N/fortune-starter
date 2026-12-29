'use client';

import { IconArrowBackUp, IconCheck, IconDotsVertical, IconMail, IconPencil, IconSend, IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmButton } from '@/components/confirm-button';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LoadingButton } from '@/components/ui/loading-button';
import { useAction } from '@/hooks/use-action';
import { submitProps, useActionForm } from '@/lib/form';
import { decimal, z } from '@/lib/validation';
import { convertQuotation, deleteQuotation, mailQuotation, setQuotationStatus } from '../actions';
import { NEXT_STEPS } from '../input';

const ICONS = { sent: IconSend, accepted: IconCheck, rejected: IconX, draft: IconArrowBackUp };

/** The next sensible step is the button; the others are in the menu. */
export function QuotationActions({
  id,
  number,
  status,
  canConvert,
  foreign
}: {
  id: string;
  number: string;
  status: keyof typeof NEXT_STEPS;
  canConvert: boolean;
  /** Set when the quotation is not in the currency of the books. */ foreign: { from: string; to: string } | null;
}) {
  const t = useTranslations('quotations');
  const common = useTranslations('common');
  const router = useRouter();
  const move = useAction(setQuotationStatus, { done: t('done') });
  const mail = useAction(mailQuotation, { done: t('mailed') });
  const convert = useAction(convertQuotation, {
    onSuccess: (invoice) => {
      // The offer was made with a VAT rate that is no longer the rate of today.
      if (invoice.changed) toast.warning(t('convertedChanged'), { duration: 12_000 });
      else toast.success(t('converted'));
      router.push(`/invoices/${invoice.id}`);
    }
  });
  const busy = move.pending || mail.pending || convert.pending;
  const editable = status === 'draft' || status === 'sent';
  const main = status === 'accepted' ? null : status === 'rejected' ? null : ('accepted' as const);
  const others = NEXT_STEPS[status].filter((step) => step !== main);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<LoadingButton variant='outline' size='icon' loading={busy} disabled={busy} aria-label={common('more')} />}>
          <IconDotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-52'>
          {editable && (
            <DropdownMenuItem onClick={() => mail.run({ id })}>
              <IconMail />
              {t('actions.email')}
            </DropdownMenuItem>
          )}
          {others.map((step) => {
            const Icon = ICONS[step];
            return (
              <DropdownMenuItem key={step} onClick={() => move.run({ id, status: step })}>
                <Icon />
                {t(`actions.${step}`)}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {status === 'draft' && (
        <ConfirmButton
          variant='outline'
          title={t('actions.deleteTitle', { number })}
          confirm={common('delete')}
          destructive
          action={deleteQuotation}
          input={{ id }}
          done={common('deleted')}
          onSuccess={() => router.push('/quotations')}
        >
          {common('delete')}
        </ConfirmButton>
      )}
      {editable && (
        <Link href={`/quotations/${id}/edit`} className={buttonVariants({ variant: 'outline' })}>
          <IconPencil />
          {common('edit')}
        </Link>
      )}
      {main && (
        <LoadingButton loading={move.pending} disabled={busy} onClick={() => move.run({ id, status: main })}>
          {t(`actions.${main}`)}
        </LoadingButton>
      )}
      {status === 'accepted' && canConvert && !foreign && (
        <LoadingButton loading={convert.pending} disabled={busy} onClick={() => convert.run({ id })}>
          {t('actions.convert')}
        </LoadingButton>
      )}
      {status === 'accepted' && canConvert && foreign && <ConvertForeign id={id} {...foreign} />}
    </>
  );
}

/** VAT is owed in the currency of the books, so the rate of the day is asked before the invoice is made. */
function ConvertForeign({ id, from, to }: { id: string; from: string; to: string }) {
  const t = useTranslations('quotations');
  const docs = useTranslations('documents');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useActionForm({
    schema: z.object({ exchangeRate: decimal({ scale: 8, positive: true, max: 1_000_000 }) }),
    defaultValues: { exchangeRate: '' },
    action: ({ exchangeRate }) => convertQuotation({ id, exchangeRate }),
    onSuccess: (invoice) => {
      // The offer was made with a VAT rate that is no longer the rate of today.
      if (invoice.changed) toast.warning(t('convertedChanged'), { duration: 12_000 });
      else toast.success(t('converted'));
      router.push(`/invoices/${invoice.id}`);
    }
  });
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('actions.convert')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('actions.convert')}</DialogTitle>
          </DialogHeader>
          <form {...submitProps(form)} className='space-y-4'>
            <form.AppField name='exchangeRate'>
              {(field) => <field.NumberField label={`${docs('exchangeRate', { currency: to })} (1 ${from} = ? ${to})`} required autoFocus />}
            </form.AppField>
            <form.AppForm>
              <form.SubmitButton>{t('actions.convert')}</form.SubmitButton>
            </form.AppForm>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
