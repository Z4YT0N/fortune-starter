import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page';
import { Skeleton } from '@/components/ui/skeleton';
import { definePage } from '@/core/context/define-page';
import { todayIn } from '@/lib/dates';
import { PeriodPicker } from '@/modules/reports/components/period-picker';
import { ReportPanel } from '@/modules/reports/components/report-panel';
import { SalesChart } from '@/modules/reports/components/sales-chart';
import { readPeriod } from '@/modules/reports/period';
import { reports } from '@/modules/reports/reports';

export default definePage({ permission: 'reports.read' }, async ({ ctx, search }) => {
  const t = await getTranslations('reports');
  const today = todayIn(ctx.org.timezone);
  const period = readPeriod(search, today);
  const panel = (key: string) => {
    const report = reports.find((item) => item.key === key)!;
    return (
      <Suspense key={`${key}${period.from}${period.to}`} fallback={<Skeleton className='h-64 rounded-lg' />}>
        <ReportPanel report={report} period={period} ctx={ctx} chart={key === 'sales' ? () => <SalesChart ctx={ctx} period={period} /> : undefined} />
      </Suspense>
    );
  };
  return (
    <>
      <PageHeader title={t('title')}>
        <PeriodPicker period={period} today={today} />
      </PageHeader>
      <div className='space-y-4'>
        {panel('sales')}
        {panel('vat')}
        {panel('aging')}
        <div className='grid grid-cols-1 items-start gap-4 xl:grid-cols-2'>
          {panel('customers')}
          {panel('products')}
        </div>
      </div>
    </>
  );
});
