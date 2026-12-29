import { getTranslations } from 'next-intl/server';
import { ColumnChart } from '@/components/column-chart';
import { Panel } from '@/components/page';
import { Money } from '@/components/values';
import { withOrg, type Context } from '@/core/context/context';
import { todayIn } from '@/lib/dates';
import { currencyExponent, formatAmount } from '@/lib/money';
import Link from 'next/link';
import { presetPeriod, type Period } from '../period';
import { salesByMonth } from '../reports';

export async function SalesChart({ ctx, period }: { ctx: Context; period: Period }) {
  const t = await getTranslations('reports');
  const months = await withOrg(ctx, (tx) => salesByMonth(tx, period));
  const unit = 10 ** currencyExponent(ctx.org.baseCurrency);
  const language = `${ctx.locale}-u-nu-latn-ca-gregory`;
  const month = new Intl.DateTimeFormat(language, { month: 'short', timeZone: 'UTC' });
  const full = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const compact = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 });
  return (
    <ColumnChart
      label={t('names.sales')}
      formatTick={(value) => compact.format(value / unit)}
      columns={months.map((row) => {
        const date = new Date(`${row.month}-01T00:00:00Z`);
        return {
          key: row.month,
          label: month.format(date),
          value: row.net,
          name: `${full.format(date)}: ${formatAmount(row.net, ctx.org.baseCurrency)}`,
          tooltip: (
            <>
              <span className='block font-semibold'>
                <Money amount={row.net} currency={ctx.org.baseCurrency} locale={ctx.locale} />
              </span>
              <span className='text-muted-foreground'>{full.format(date)}</span>
            </>
          )
        };
      })}
    />
  );
}

export async function SalesOverview({ ctx }: { ctx: Context }) {
  const t = await getTranslations('reports');
  return (
    <Panel
      title={t('overview')}
      actions={
        <Link href='/reports' className='text-sm text-primary hover:underline'>
          {t('nav')}
        </Link>
      }
    >
      <div className='pt-2'>
        <SalesChart ctx={ctx} period={presetPeriod('last_12_months', todayIn(ctx.org.timezone))} />
      </div>
    </Panel>
  );
}
