import { and, asc, eq, isNull } from 'drizzle-orm';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Attachments } from '@/components/attachments';
import { Facts, PageHeader, Panel } from '@/components/page';
import { Status } from '@/components/status';
import { DateTime, Day, Ltr, Money, Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { documentUrl } from '@/core/documents/url';
import { filesOf } from '@/core/files/files';
import { paymentGateway } from '@/core/integrations/payments';
import { todayIn } from '@/lib/dates';
import { currencyLabel, formatAmount } from '@/lib/money';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { DocumentButtons, DraftActions, IssuedActions, PaymentSheet, ReceiptHandled, VoidPayment } from '@/modules/invoicing/components/invoice-actions';
import { Settlement } from '@/modules/invoicing/components/settlement';
import { InvoiceStateTag } from '@/modules/invoicing/components/state-tag';
import { invoiceState } from '@/modules/invoicing/list';
import { balanceOf } from '@/modules/invoicing/payments';
import { gatewayReceipts, invoices, payments } from '@/modules/invoicing/schema';
import { invoiceById } from '@/modules/invoicing/service';

export default definePage({ permission: 'invoices.read' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const { id } = params;
  const [t, docs] = await Promise.all([getTranslations('invoicing'), getTranslations('documents')]);
  const data = await withOrg(ctx, async (tx) => {
    const invoice = await invoiceById(tx, id);
    if (!invoice) return null;
    return {
      invoice,
      balance: await balanceOf(tx, id),
      original: invoice.originalInvoiceId ? await invoiceById(tx, invoice.originalInvoiceId) : null,
      receipts: await tx.select().from(payments).where(eq(payments.invoiceId, id)).orderBy(asc(payments.createdAt)),
      unmatched: await tx
        .select()
        .from(gatewayReceipts)
        .where(and(eq(gatewayReceipts.invoiceId, id), isNull(gatewayReceipts.paymentId), isNull(gatewayReceipts.handledAt))),
      notes: await tx.select().from(invoices).where(eq(invoices.originalInvoiceId, id)).orderBy(asc(invoices.createdAt)),
      attachments: await filesOf(tx, 'invoices', id)
    };
  });
  if (!data) notFound();
  const { invoice, balance, original, receipts, unmatched, notes, attachments } = data;
  const today = todayIn(ctx.org.timezone);
  const state = invoiceState({ ...invoice, paymentStatus: balance?.paymentStatus ?? null }, today);
  const url = documentUrl('invoice', invoice.id);
  const can = { write: ctx.can('invoices.write'), issue: ctx.can('invoices.issue'), credit: ctx.can('invoices.credit'), record: ctx.can('payments.record') };
  const amount = `${formatAmount(invoice.total, invoice.currency)} ${currencyLabel(invoice.currency, ctx.locale)}`;
  const isDraft = invoice.status === 'draft';

  return (
    <>
      <PageHeader
        title={invoice.number ? <Ltr>{invoice.number}</Ltr> : t(invoice.kind === 'credit_note' ? 'draftCredit' : 'draftInvoice')}
        back={{ href: '/invoices', label: t('title') }}
        meta={!isDraft && <InvoiceStateTag state={state} />}
      >
        <DocumentButtons url={url} />
        {isDraft ? (
          <DraftActions id={invoice.id} version={invoice.updatedAt.toISOString()} kind={invoice.kind} amount={amount} can={can} />
        ) : (
          <>
            <IssuedActions id={invoice.id} kind={invoice.kind} balance={balance?.balance ?? 0} can={can} online={Boolean(paymentGateway())} />
            {can.record && balance && balance.balance !== 0 && (
              <PaymentSheet invoiceId={invoice.id} currency={invoice.currency} balance={balance.balance} today={today} />
            )}
          </>
        )}
      </PageHeader>

      <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]'>
        <div className='min-w-0'>
          {/* The document itself, exactly as it prints. */}
          <iframe
            src={`${url}?format=html&v=${invoice.updatedAt.getTime()}`}
            title={docs('preview')}
            // The page is ours and has no scripts; this keeps it that way.
            sandbox='allow-same-origin'
            className='h-[72svh] w-full rounded-lg border bg-muted lg:h-[calc(100svh-9rem)]'
          />
        </div>
        <div className='order-first space-y-4 lg:order-none'>
          <Panel>
            <p className='text-muted-foreground'>{t(invoice.kind === 'credit_note' ? 'kinds.credit_note' : `taxTypes.${invoice.taxType}`)}</p>
            <p className='mt-0.5 text-3xl font-semibold'>
              <Money amount={invoice.total} currency={invoice.currency} locale={ctx.locale} />
            </p>
            {balance && (
              <div className='mt-4'>
                <Settlement
                  paid={balance.paid}
                  credited={balance.credited}
                  balance={balance.balance}
                  late={state === 'overdue'}
                  currency={invoice.currency}
                  locale={ctx.locale}
                />
              </div>
            )}
            <Facts
              className='mt-4 grid-cols-2 border-t pt-4 md:grid-cols-2'
              items={[
                {
                  label: t('fields.customer'),
                  value: ctx.can('customers.read') ? (
                    <Link href={`/customers/${invoice.customerId}`} className='hover:underline'>
                      <Name>{localName(invoice.buyer, ctx.locale)}</Name>
                    </Link>
                  ) : (
                    <Name>{localName(invoice.buyer, ctx.locale)}</Name>
                  )
                },
                { label: t('fields.issueDate'), value: invoice.issuedAt && <DateTime value={invoice.issuedAt} timeZone={ctx.org.timezone} /> },
                { label: t('fields.dueDate'), value: invoice.dueDate && <Day value={invoice.dueDate} /> },
                { label: t('fields.reference'), value: invoice.reference && <Name>{invoice.reference}</Name> },
                {
                  label: t('fields.original'),
                  value: original && (
                    <Link href={`/invoices/${original.id}`} className='hover:underline'>
                      <Ltr>{original.number}</Ltr>
                    </Link>
                  )
                }
              ]}
            />
          </Panel>

          {unmatched.length > 0 && (
            <Panel title={<Status tone='warning'>{t('unmatched')}</Status>}>
              <p className='mb-3 text-sm text-muted-foreground'>{t('unmatchedText')}</p>
              <ul className='space-y-3'>
                {unmatched.map((receipt) => (
                  <li key={receipt.id}>
                    <Money amount={receipt.amount} currency={receipt.currency} locale={ctx.locale} className='font-medium' />
                    <p className='text-sm text-muted-foreground'>
                      <DateTime value={receipt.createdAt} timeZone={ctx.org.timezone} />
                    </p>
                    <Ltr className='block text-xs break-all text-muted-foreground'>{receipt.gatewayRef}</Ltr>
                    {can.record && <ReceiptHandled id={receipt.id} />}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {invoice.kind === 'invoice' && !isDraft && (
            <Panel title={t('payments')} flush>
              {receipts.length ? (
                <ul>
                  {receipts.map((receipt) => (
                    <li key={receipt.id} className='flex items-center gap-3 border-b px-4 py-2 last:border-0'>
                      <div className='min-w-0'>
                        <a href={documentUrl('receipt', receipt.id)} target='_blank' rel='noreferrer' className='font-medium hover:underline'>
                          <Ltr>{receipt.number}</Ltr>
                        </a>
                        <p className='text-sm text-muted-foreground'>
                          <Day value={receipt.paidOn} /> <span className='mx-1'>{t(`methods.${receipt.method}`)}</span>
                        </p>
                      </div>
                      <div className='ms-auto text-end'>
                        <Money
                          amount={receipt.kind === 'refund' ? -receipt.amount : receipt.amount}
                          currency={receipt.currency}
                          locale={ctx.locale}
                          hideCurrency
                          className={receipt.voidedAt ? 'text-muted-foreground line-through' : 'font-medium'}
                        />
                        {receipt.voidedAt && <Status className='flex justify-end'>{t('voided')}</Status>}
                      </div>
                      {!receipt.voidedAt && ctx.can('payments.void') && <VoidPayment id={receipt.id} number={receipt.number!} />}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='px-4 py-5 text-muted-foreground'>{t('noPayments')}</p>
              )}
            </Panel>
          )}

          {notes.length > 0 && (
            <Panel title={t('creditNotes')} flush>
              <ul>
                {notes.map((note) => (
                  <li key={note.id} className='flex items-center justify-between border-b px-4 py-2 last:border-0'>
                    <Link href={`/invoices/${note.id}`} className='font-medium hover:underline'>
                      {note.number ? <Ltr>{note.number}</Ltr> : t('draft')}
                    </Link>
                    <Money amount={-note.total} currency={note.currency} locale={ctx.locale} hideCurrency />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Attachments scope='invoices' entityId={invoice.id} files={attachments} canWrite={can.write} />
        </div>
      </div>
    </>
  );
});
