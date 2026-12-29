import 'server-only';
import { getTranslations } from 'next-intl/server';
import writeXlsxFile from 'write-excel-file/node';
import { todayIn } from '@/lib/dates';
import type { Context } from '../context/context';
import type { ExportColumn } from './define-list';

const FORMATS = { text: undefined, number: '0.####', money: '#,##0.00', day: 'dd/mm/yyyy' };

/** Rows as an Excel download. Lists and reports both use it. */
export async function excelResponse<Row>(ctx: Context, file: { name: string; sheet: string; columns: ExportColumn<Row>[]; rows: Row[] }) {
  const t = await getTranslations();
  const text = (key: string) => (t.has(key as 'team.name') ? t(key as 'team.name') : key);
  const header = file.columns.map((column) => ({ value: t(column.label as 'team.name'), fontWeight: 'bold' as const, backgroundColor: '#eeeeee' }));
  const body = file.rows.map((row) =>
    file.columns.map((column) => {
      const value = column.value(row, text);
      if (value === null || value === undefined || value === '') return null;
      if (column.type === 'day') return { value: new Date(`${value}T00:00:00Z`), type: Date, format: FORMATS.day };
      // Text stays text, so a phone number keeps its zero and a cell can never start a formula.
      if (typeof value === 'number') return { value, type: Number, format: FORMATS[column.type ?? 'number'] };
      return { value: String(value), type: String };
    })
  );
  const buffer = await writeXlsxFile([header, ...body], {
    columns: file.columns.map((column) => ({ width: column.width ?? 18 })),
    rightToLeft: ctx.locale === 'ar',
    stickyRowsCount: 1,
    // Excel refuses these characters and names over 31 characters.
    sheet: file.sheet.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)
  }).toBuffer();
  return new Response(new Uint8Array(buffer), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${file.name}-${todayIn(ctx.org.timezone)}.xlsx"`,
      'cache-control': 'private, no-store'
    }
  });
}
