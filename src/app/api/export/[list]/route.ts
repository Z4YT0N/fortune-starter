import { getTranslations } from 'next-intl/server';
import writeXlsxFile from 'write-excel-file/node';
import { withOrg, actorOf } from '@/core/context/context';
import { audit } from '@/core/audit/audit';
import { defineRoute } from '@/core/context/define-route';
import { AppError } from '@/core/errors';
import { loadForExport } from '@/core/lists/define-list';
import { todayIn } from '@/lib/dates';
import { ids } from '@/lib/validation';
import { moduleServers } from '@/modules/server';

const FORMATS = { text: undefined, number: '0.####', money: '#,##0.00' };

/** Any list as an Excel file, with the filters and order of the screen it was asked from. */
export const GET = defineRoute({ permission: null }, async ({ request, ctx, params }) => {
  const list = moduleServers.flatMap((module) => module.lists ?? []).find((item) => item.key === params.list);
  if (!list) throw new AppError('not_found');
  if (!ctx.can(list.permission)) throw new AppError('forbidden');

  const search = Object.fromEntries(new URL(request.url).searchParams);
  const chosen = search.ids ? ids().safeParse(search.ids.split(',')) : null;
  if (chosen && !chosen.success) throw new AppError('invalid_input');
  const rows = await loadForExport(ctx, list, search, chosen?.data);
  const t = await getTranslations();

  const header = list.export.map((column) => ({ value: t(column.label as 'team.name'), fontWeight: 'bold' as const, backgroundColor: '#eeeeee' }));
  const body = rows.map((row) =>
    list.export.map((column) => {
      const value = column.value(row);
      if (value === null || value === undefined || value === '') return null;
      // Text stays text, so a phone number keeps its zero and a cell can never start a formula.
      if (typeof value === 'number') return { value, type: Number, format: FORMATS[column.type ?? 'number'] };
      return { value: String(value), type: String };
    })
  );
  const file = await writeXlsxFile([header, ...body], {
    columns: list.export.map((column) => ({ width: column.width ?? 18 })),
    rightToLeft: ctx.locale === 'ar',
    stickyRowsCount: 1,
    sheet: t(`permissions.areas.${list.permission.split('.')[0]}` as 'team.name').slice(0, 30)
  }).toBuffer();

  await withOrg(ctx, (tx) => audit(tx, actorOf(ctx), { action: 'list.exported', entity: { type: 'list', label: list.key }, changes: { rows: { to: rows.length } } }));
  return new Response(new Uint8Array(file), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${list.key}-${todayIn(ctx.org.timezone)}.xlsx"`,
      'cache-control': 'private, no-store'
    }
  });
});
