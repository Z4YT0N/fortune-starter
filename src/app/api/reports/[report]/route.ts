import { getTranslations } from 'next-intl/server';
import { audit } from '@/core/audit/audit';
import { actorOf, withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { AppError } from '@/core/errors';
import { EXPORT_LIMIT } from '@/core/lists/define-list';
import { excelResponse } from '@/core/lists/excel';
import { todayIn } from '@/lib/dates';
import { readPeriod } from '@/modules/reports/period';
import { excelColumns, reports } from '@/modules/reports/reports';

/** A report as an Excel file: all rows, not only the first ones shown on screen. */
export const GET = defineRoute({ permission: 'reports.read' }, async ({ request, ctx, params }) => {
  const report = reports.find((item) => item.key === params.report);
  if (!report) throw new AppError('not_found');
  const period = readPeriod(Object.fromEntries(new URL(request.url).searchParams), todayIn(ctx.org.timezone));
  const t = await getTranslations('reports');
  const name = t(`names.${report.key as 'vat'}`);
  const rows = await withOrg(ctx, async (tx) => {
    const found = await report.load(tx, { ...period, ctx, limit: EXPORT_LIMIT });
    await audit(tx, actorOf(ctx), {
      action: 'list.exported',
      entity: { type: 'list', label: name },
      changes: { rows: { to: found.length } }
    });
    return report.key === 'vat' ? found.map((row) => ({ ...row, category: t(`categories.${row.category as 'S'}`) })) : found;
  });
  return excelResponse(ctx, { name: report.key, sheet: name, columns: excelColumns(report, ctx.org.baseCurrency), rows });
});
