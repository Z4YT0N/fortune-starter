import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Attachments } from '@/components/attachments';
import { Facts, PageHeader, Panel } from '@/components/page';
import { Day, Ltr, Money, Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { documentUrl } from '@/core/documents/url';
import { filesOf } from '@/core/files/files';
import { todayIn } from '@/lib/dates';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { DocumentButtons } from '@/modules/invoicing/components/invoice-actions';
import { invoiceById } from '@/modules/invoicing/service';
import { QuotationActions } from '@/modules/quotations/components/quotation-actions';
import { QuotationStateTag } from '@/modules/quotations/components/state-tag';
import { quotationState } from '@/modules/quotations/list';
import { quotationById } from '@/modules/quotations/service';

export default definePage({ permission: 'quotations.read' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const [t, docs] = await Promise.all([getTranslations('quotations'), getTranslations('documents')]);
  const { quotation, invoice, attachments } = await withOrg(ctx, async (tx) => {
    const row = await quotationById(tx, params.id);
    return {
      quotation: row,
      invoice: row?.convertedInvoiceId ? await invoiceById(tx, row.convertedInvoiceId) : null,
      attachments: await filesOf(tx, 'quotations', params.id)
    };
  });
  if (!quotation) notFound();
  const url = documentUrl('quotation', quotation.id);
  const customer = <Name>{localName(quotation.buyer, ctx.locale)}</Name>;
  return (
    <>
      <PageHeader
        title={<Ltr>{quotation.number}</Ltr>}
        back={{ href: '/quotations', label: t('title') }}
        meta={<QuotationStateTag state={quotationState(quotation, todayIn(ctx.org.timezone))} />}
      >
        <DocumentButtons url={url} />
        {ctx.can('quotations.write') && !quotation.convertedInvoiceId && (
          <QuotationActions
            id={quotation.id}
            number={quotation.number!}
            status={quotation.status}
            canConvert={ctx.can('quotations.convert')}
            foreign={quotation.currency === ctx.org.baseCurrency ? null : { from: quotation.currency, to: ctx.org.baseCurrency }}
          />
        )}
      </PageHeader>
      <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]'>
        <div className='min-w-0'>
          <iframe
            src={`${url}?format=html&v=${quotation.updatedAt.getTime()}`}
            title={docs('preview')}
            // The page is ours and has no scripts; this keeps it that way.
            sandbox='allow-same-origin'
            className='h-[72svh] w-full rounded-lg border bg-muted lg:h-[calc(100svh-9rem)]'
          />
        </div>
        <div className='order-first space-y-4 lg:order-none'>
          <Panel>
            <p className='text-muted-foreground'>{t('fields.total')}</p>
            <p className='mt-0.5 text-3xl font-semibold'>
              <Money amount={quotation.total} currency={quotation.currency} locale={ctx.locale} />
            </p>
            <Facts
              className='mt-4 grid-cols-2 border-t pt-4 md:grid-cols-2'
              items={[
                {
                  label: t('fields.customer'),
                  value: ctx.can('customers.read') ? (
                    <Link href={`/customers/${quotation.customerId}`} className='hover:underline'>
                      {customer}
                    </Link>
                  ) : (
                    customer
                  )
                },
                { label: t('fields.issueDate'), value: <Day value={quotation.issueDate} /> },
                { label: t('fields.validUntil'), value: <Day value={quotation.validUntil} /> },
                { label: t('fields.reference'), value: quotation.reference && <Name>{quotation.reference}</Name> },
                {
                  label: t('fields.invoice'),
                  value: invoice && (
                    <Link href={`/invoices/${invoice.id}`} className='hover:underline'>
                      {invoice.number ? <Ltr>{invoice.number}</Ltr> : t('states.draft')}
                    </Link>
                  )
                }
              ]}
            />
          </Panel>
          <Attachments scope='quotations' entityId={quotation.id} files={attachments} canWrite={ctx.can('quotations.write')} />
        </div>
      </div>
    </>
  );
});
