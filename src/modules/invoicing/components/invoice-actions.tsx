'use client';

import {
  IconBrandWhatsapp,
  IconDotsVertical,
  IconFileDownload,
  IconLink,
  IconMail,
  IconPencil,
  IconPrinter,
  IconReceiptRefund,
  IconRefresh,
  IconTrash
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmButton } from '@/components/confirm-button';
import { DayField, NumberField, SelectField, TextField } from '@/components/forms/fields';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LoadingButton } from '@/components/ui/loading-button';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { useAction } from '@/hooks/use-action';
import { copyText } from '@/lib/clipboard';
import { submitProps, useActionForm } from '@/lib/form';
import { currencyExponent, minorToDecimal } from '@/lib/money';
import { text, z } from '@/lib/validation';
import {
  createPaymentLink,
  deleteDraft,
  issueInvoice,
  markReceiptHandled,
  recordPayment,
  refreshPayments,
  sendInvoice,
  startCreditNote,
  voidPayment
} from '../actions';
import { PAYMENT_METHODS, paymentInput } from '../input';

/** Prints the page the customer would receive, not the screen: loads it out of sight and prints that. */
export function printDocument(url: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.src = `${url}?format=html`;
  frame.addEventListener('load', async () => {
    await frame.contentDocument?.fonts.ready;
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  });
  document.body.append(frame);
}

export function ReceiptHandled({ id }: { id: string }) {
  const t = useTranslations('invoicing');
  const common = useTranslations('common');
  const { run, pending } = useAction(markReceiptHandled, { done: common('saved') });
  return (
    <LoadingButton variant='outline' size='sm' className='mt-1.5' loading={pending} disabled={pending} onClick={() => run({ id })}>
      {t('markHandled')}
    </LoadingButton>
  );
}

export function DocumentButtons({ url }: { url: string }) {
  const t = useTranslations('documents');
  return (
    <>
      <Button variant='outline' size='icon' onClick={() => printDocument(url)} aria-label={t('print')} title={t('print')}>
        <IconPrinter />
      </Button>
      <a href={`${url}?download`} className={buttonVariants({ variant: 'outline', size: 'icon' })} aria-label={t('pdf')} title={t('pdf')} download>
        <IconFileDownload />
      </a>
    </>
  );
}

type Can = { write: boolean; issue: boolean; credit: boolean; record: boolean };

export function DraftActions({ id, version, kind, amount, can }: { id: string; version: string; kind: string; amount: string; can: Can }) {
  const t = useTranslations('invoicing');
  const common = useTranslations('common');
  const router = useRouter();
  const allowed = kind === 'credit_note' ? can.credit : can.issue;
  return (
    <>
      {can.write && (
        <>
          <ConfirmButton
            variant='ghost'
            size='icon'
            aria-label={t('deleteDraft')}
            title={t('deleteDraftTitle')}
            confirm={common('delete')}
            destructive
            action={deleteDraft}
            input={{ id }}
            done={common('deleted')}
            onSuccess={() => router.push('/invoices')}
          >
            <IconTrash />
          </ConfirmButton>
          <Link href={`/invoices/${id}/edit`} className={buttonVariants({ variant: 'outline' })}>
            <IconPencil />
            {common('edit')}
          </Link>
        </>
      )}
      {allowed && (
        <ConfirmButton
          title={t('issueTitle', { kind, amount })}
          text={t('issueText')}
          confirm={t('issue')}
          action={issueInvoice}
          input={{ id, version }}
          onSuccess={({ number }) => toast.success(t('issued', { number }))}
        >
          {t(kind === 'credit_note' ? 'issueCredit' : 'issueInvoice')}
        </ConfirmButton>
      )}
    </>
  );
}

export function IssuedActions({ id, kind, balance, can, online }: { id: string; kind: string; balance: number; can: Can; online: boolean }) {
  const t = useTranslations('invoicing');
  const common = useTranslations('common');
  const router = useRouter();
  const send = useAction(sendInvoice, { done: t('sent') });
  const credit = useAction(startCreditNote, { onSuccess: (note) => router.push(`/invoices/${note.id}/edit`) });
  const refresh = useAction(refreshPayments, { done: t('refreshed') });
  const link = useAction(createPaymentLink, {
    onSuccess: async ({ url }) => {
      const copied = await copyText(url);
      toast.success(t(copied ? 'linkCopied' : 'paymentLink'), { description: url, duration: 10_000 });
    }
  });
  const busy = send.pending || credit.pending || refresh.pending || link.pending;
  const payable = kind === 'invoice' && can.record && online;
  if (!can.issue && !payable && !can.credit) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<LoadingButton variant='outline' size='icon' loading={busy} disabled={busy} aria-label={common('more')} />}>
        <IconDotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-60'>
        {can.issue && (
          <>
            <DropdownMenuItem onClick={() => send.run({ id, channel: 'email' })}>
              <IconMail />
              {t('send')} {t('sendEmail')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => send.run({ id, channel: 'whatsapp' })}>
              <IconBrandWhatsapp />
              {t('send')} {t('sendWhatsapp')}
            </DropdownMenuItem>
          </>
        )}
        {payable && balance > 0 && (
          <>
            <DropdownMenuItem onClick={() => link.run({ id })}>
              <IconLink />
              {t('paymentLink')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => refresh.run({ id })}>
              <IconRefresh />
              {t('refresh')}
            </DropdownMenuItem>
          </>
        )}
        {kind === 'invoice' && can.credit && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => credit.run({ id })}>
              <IconReceiptRefund />
              {t('createCredit')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Records money in, or money back when the customer is owed some. */
export function PaymentSheet({ invoiceId, currency, balance, today }: { invoiceId: string; currency: string; balance: number; today: string }) {
  const t = useTranslations('invoicing');
  const [open, setOpen] = useState(false);
  const refund = balance < 0;
  const label = t(refund ? 'recordRefund' : 'recordPayment');
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button />}>{label}</SheetTrigger>
      <SheetContent className='max-w-md'>
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
        </SheetHeader>
        <SheetBody>
          <PaymentForm
            // The amount due may have changed since the sheet was last open.
            key={balance}
            {...{ invoiceId, currency, balance, today, refund }}
            onDone={() => setOpen(false)}
          />
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function PaymentForm({
  invoiceId,
  currency,
  balance,
  today,
  refund,
  onDone
}: {
  invoiceId: string;
  currency: string;
  balance: number;
  today: string;
  refund: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('invoicing');
  const common = useTranslations('common');
  const form = useActionForm({
    schema: paymentInput,
    defaultValues: {
      invoiceId,
      kind: refund ? ('refund' as const) : ('payment' as const),
      amount: minorToDecimal(Math.abs(balance), currencyExponent(currency)),
      method: 'bank_transfer' as (typeof PAYMENT_METHODS)[number],
      paidOn: today,
      reference: '' as string | null | undefined,
      note: '' as string | null | undefined
    },
    action: recordPayment,
    onSuccess: ({ number }) => {
      toast.success(t('paymentSaved', { number }));
      onDone();
    }
  });
  return (
    <form {...submitProps(form)} className='space-y-3'>
      <form.AppField name='amount'>{() => <NumberField label={`${t('fields.amount')} (${currency})`} required autoFocus />}</form.AppField>
      <form.AppField name='method'>
        {() => <SelectField label={t('fields.method')} options={PAYMENT_METHODS.map((value) => ({ value, label: t(`methods.${value}`) }))} />}
      </form.AppField>
      <form.AppField name='paidOn'>{() => <DayField label={t('fields.paidOn')} required />}</form.AppField>
      <form.AppField name='reference'>{() => <TextField label={t('fields.reference')} />}</form.AppField>
      <form.AppField name='note'>{() => <TextField label={t('note')} />}</form.AppField>
      <form.AppForm>
        <form.SubmitButton className='w-full'>{common('save')}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

export function VoidPayment({ id, number }: { id: string; number: string }) {
  const t = useTranslations('invoicing');
  const common = useTranslations('common');
  const [open, setOpen] = useState(false);
  const form = useActionForm({
    schema: z.object({ reason: text(300) }),
    defaultValues: { reason: '' },
    action: (values) => voidPayment({ id, ...values }),
    onSuccess: () => {
      toast.success(t('voided'));
      setOpen(false);
    }
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant='ghost' size='sm' />}>{t('void')}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('voidTitle', { number })}</DialogTitle>
          <DialogDescription>{t('voidText')}</DialogDescription>
        </DialogHeader>
        <form {...submitProps(form)} className='space-y-4'>
          <form.AppField name='reason'>{(field) => <field.TextField label={t('voidReason')} required autoFocus />}</form.AppField>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setOpen(false)}>
              {common('cancel')}
            </Button>
            <form.AppForm>
              <form.SubmitButton variant='destructive'>{t('void')}</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
