import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { MoneyStrip, type StripPart } from '@/components/money-strip';
import { Panel } from '@/components/page';
import { Day, Ltr, Money, Name } from '@/components/values';
import { withOrg, type Context } from '@/core/context/context';
import { todayIn } from '@/lib/dates';
import { localName } from '@/lib/text';
import { headline, latestInvoices, receivables, type Receivables } from '../insights';
import { invoiceState } from '../list';
import { InvoiceStateTag } from './state-tag';

async function agingParts(data: Receivables, ctx: Context): Promise<StripPart[]> {
  const t = await getTranslations('invoicing.aging');
  const colors = { current: 'settled', d30: 'late1', d60: 'late2', older: 'late3' } as const;
  return (Object.keys(colors) as (keyof typeof colors)[]).map((key) => ({
    key,
    color: colors[key],
    label: t(key),
    amount: data[key],
    value: <Money amount={data[key]} currency={ctx.org.baseCurrency} locale={ctx.locale} />
  }));
}

/** The first question of the day: who owes us money, and how late is it? */
export async function ReceivablesOverview({ ctx }: { ctx: Context }) {
  const t = await getTranslations('invoicing');
  const today = todayIn(ctx.org.timezone);
  const { owed, figures } = await withOrg(ctx, async (tx) => ({ owed: await receivables(tx, today), figures: await headline(tx, today) }));
  const total = owed.current + owed.d30 + owed.d60 + owed.older;
  const money = (amount: number) => <Money amount={amount} currency={ctx.org.baseCurrency} locale={ctx.locale} />;
  const tiles = [
    { label: `${t('sales')}، ${t('thisMonth')}`, value: money(figures.thisMonth), href: `/invoices?from=${today.slice(0, 7)}-01` },
    { label: `${t('sales')}، ${t('lastMonth')}`, value: money(figures.lastMonth) },
    { label: t('collected'), value: money(figures.collected), href: `/payments?from=${today.slice(0, 7)}-01` },
    { label: t('drafts'), value: figures.drafts, href: '/invoices?state=draft' }
  ];
  return (
    <section className='rounded-lg border bg-card'>
      <div className='p-5'>
        <div className='mb-4 flex flex-wrap items-baseline justify-between gap-x-6'>
          <h2 className='text-lg font-semibold'>{t('receivables')}</h2>
          <Link href='/invoices?state=unpaid,partial,overdue&sort=dueDate' className='text-3xl font-semibold hover:underline'>
            {money(total)}
          </Link>
        </div>
        {total ? <MoneyStrip size='lg' parts={await agingParts(owed, ctx)} /> : <p className='text-muted-foreground'>{t('receivablesEmpty')}</p>}
      </div>
      <dl className='grid grid-cols-2 border-t lg:grid-cols-4'>
        {tiles.map((tile) => (
          <div key={tile.label} className='border-border px-5 py-3 not-last:border-e max-lg:nth-[2]:border-e-0 max-lg:nth-[-n+2]:border-b'>
            <dt className='text-sm text-muted-foreground'>{tile.label}</dt>
            <dd className='text-xl font-semibold'>
              {tile.href ? (
                <Link href={tile.href} className='hover:underline'>
                  {tile.value}
                </Link>
              ) : (
                tile.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export async function LatestInvoices({ ctx }: { ctx: Context }) {
  const t = await getTranslations('invoicing');
  const common = await getTranslations('common');
  const rows = await withOrg(ctx, (tx) => latestInvoices(tx, 6));
  if (!rows.length) return null;
  return (
    <Panel
      flush
      title={t('recent')}
      actions={
        <Link href='/invoices' className='text-sm text-primary hover:underline'>
          {common('viewAll')}
        </Link>
      }
    >
      <InvoiceRows rows={rows} ctx={ctx} withCustomer />
    </Panel>
  );
}

function InvoiceRows({ rows, ctx, withCustomer }: { rows: Awaited<ReturnType<typeof latestInvoices>>; ctx: Context; withCustomer?: boolean }) {
  const today = todayIn(ctx.org.timezone);
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id} className='border-b last:border-0'>
          <Link
            href={`/invoices/${row.id}`}
            className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2 hover:bg-muted/60 sm:grid-cols-[9rem_minmax(0,1fr)_7rem_8rem_9rem]'
          >
            <Ltr className='text-start font-medium max-sm:order-3 max-sm:text-sm max-sm:font-normal max-sm:text-muted-foreground'>{row.number}</Ltr>
            <span className='truncate'>{withCustomer && <Name>{localName(row.buyer, ctx.locale)}</Name>}</span>
            <span className='hidden text-muted-foreground sm:block'>
              <Day value={row.issueDate} />
            </span>
            <span className='max-sm:order-4'>
              <InvoiceStateTag state={invoiceState(row, today)} />
            </span>
            <Money
              amount={row.kind === 'credit_note' ? -row.total : row.total}
              currency={row.currency}
              locale={ctx.locale}
              className='text-right font-medium'
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** On a customer's page: what they owe and their latest invoices. */
export async function CustomerAccount({ ctx, customerId }: { ctx: Context; customerId: string }) {
  const t = await getTranslations('invoicing');
  const today = todayIn(ctx.org.timezone);
  const { owed, rows } = await withOrg(ctx, async (tx) => ({ owed: await receivables(tx, today, customerId), rows: await latestInvoices(tx, 8, customerId) }));
  const total = owed.current + owed.d30 + owed.d60 + owed.older;
  return (
    <Panel
      flush
      title={t('statement')}
      actions={
        ctx.can('invoices.write') && (
          <Link href={`/invoices/new?customer=${customerId}`} className='text-sm text-primary hover:underline'>
            {t('newFor')}
          </Link>
        )
      }
    >
      {total > 0 && (
        <div className='border-b p-4'>
          <MoneyStrip parts={await agingParts(owed, ctx)} />
        </div>
      )}
      {rows.length ? <InvoiceRows rows={rows} ctx={ctx} /> : <p className='px-4 py-5 text-muted-foreground'>{t('statementEmpty')}</p>}
    </Panel>
  );
}
