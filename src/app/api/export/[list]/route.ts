import { getTranslations } from 'next-intl/server';
import { audit } from '@/core/audit/audit';
import { actorOf, withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { AppError } from '@/core/errors';
import { loadForExport } from '@/core/lists/define-list';
import { excelResponse } from '@/core/lists/excel';
import { findList } from '@/core/lists/registry';
import { ids } from '@/lib/validation';

/** Any list as an Excel file, with the filters and order of the screen it was asked from. */
export const GET = defineRoute({ permission: null }, async ({ request, ctx, params }) => {
  const list = findList(params.list);
  if (!list) throw new AppError('not_found');
  if (!ctx.can(list.permission)) throw new AppError('forbidden');

  const search = Object.fromEntries(new URL(request.url).searchParams);
  const chosen = search.ids ? ids().safeParse(search.ids.split(',')) : null;
  if (chosen && !chosen.success) throw new AppError('invalid_input');
  const rows = await loadForExport(ctx, list, search, chosen?.data);
  const t = await getTranslations();
  const name = t(`permissions.areas.${list.permission.split('.')[0]}` as 'team.name');
  await withOrg(ctx, (tx) =>
    audit(tx, actorOf(ctx), { action: 'list.exported', entity: { type: 'list', label: name }, changes: { rows: { to: rows.length } } })
  );
  return excelResponse(ctx, { name: list.key, sheet: name, columns: list.export, rows });
});
