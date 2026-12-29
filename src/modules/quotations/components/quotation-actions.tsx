'use client';

import { IconArrowBackUp, IconCheck, IconDotsVertical, IconMail, IconPencil, IconSend, IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ConfirmButton } from '@/components/confirm-button';
import { buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LoadingButton } from '@/components/ui/loading-button';
import { useAction } from '@/hooks/use-action';
import { convertQuotation, deleteQuotation, mailQuotation, setQuotationStatus } from '../actions';
import { NEXT_STEPS } from '../input';

const ICONS = { sent: IconSend, accepted: IconCheck, rejected: IconX, draft: IconArrowBackUp };

/** The next sensible step is the button; the others are in the menu. */
export function QuotationActions({ id, number, status, canConvert }: { id: string; number: string; status: keyof typeof NEXT_STEPS; canConvert: boolean }) {
  const t = useTranslations('quotations');
  const common = useTranslations('common');
  const router = useRouter();
  const move = useAction(setQuotationStatus, { done: t('done') });
  const mail = useAction(mailQuotation, { done: t('mailed') });
  const convert = useAction(convertQuotation, {
    onSuccess: (invoice) => {
      toast.success(t('converted'));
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
      {status === 'accepted' && canConvert && (
        <LoadingButton loading={convert.pending} disabled={busy} onClick={() => convert.run({ id })}>
          {t('actions.convert')}
        </LoadingButton>
      )}
    </>
  );
}
