import 'server-only';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Context } from '@/core/context/context';
import type { Tx } from '@/core/db/client';
import type { ExportColumn } from '@/core/lists/define-list';
import { monthStart, todayIn } from '@/lib/dates';
import { currencyExponent, minorToDecimal, trimDecimal } from '@/lib/money';
import { localName } from '@/lib/text';
import { customers } from '../customers/schema';
import { balanceBase, signed, sum } from '../invoicing/insights';
import { invoiceBalances, invoiceLines, invoices, invoiceTaxes } from '../invoicing/schema';
import type { Period } from './period';

/**
 * A report is a query and its columns. The screen and the Excel file are both made from them, so they
 * always agree. Every amount is in the currency of the books, and credit notes count as minus.
 */
export type Report = {
  key: string;
  /** False for a report about today, such as who owes money. */
  usesPeriod: boolean;
  load: (tx: Tx, options: Period & { ctx: Context; limit: number }) => Promise<ReportRow[]>;
  columns: ReportColumn[];
  /** Adds a row of totals. */
  totals?: boolean;
};
export type ReportRow = Record<string, string | number | null>;
/** `money` columns hold minor units; everything else is shown as it is. */
export type ReportColumn = { key: string; label: string; type: 'text' | 'number' | 'money'; width?: number };

const inPeriod = ({ from, to }: Period) => and(eq(invoices.status, 'issued'), gte(invoices.issueDate, from), lte(invoices.issueDate, to));
const net = sql`(${invoices.totalBase} - ${invoices.taxTotalBase})`;

/** Every month of the period, with zero for the quiet ones. */
export async function salesByMonth(tx: Tx, period: Period) {
  const rows = await tx
    .select({
      month: sql<string>`to_char(${invoices.issueDate}, 'YYYY-MM')`,
      documents: sql<number>`count(*) filter (where ${invoices.kind} = 'invoice')::int`,
      sales: sum(sql`case when ${invoices.kind} = 'invoice' then ${net} else 0 end`),
      credits: sum(sql`case when ${invoices.kind} = 'credit_note' then -${net} else 0 end`),
      net: sum(signed(net)),
      tax: sum(signed(invoices.taxTotalBase))
    })
    .from(invoices)
    .where(inPeriod(period))
    .groupBy(sql`1`);
  const found = new Map(rows.map((row) => [row.month, row]));
  const months: typeof rows = [];
  for (let day = monthStart(period.from); day <= period.to; day = monthStart(day, 1)) {
    const month = day.slice(0, 7);
    months.push(found.get(month) ?? { month, documents: 0, sales: 0, credits: 0, net: 0, tax: 0 });
  }
  return months;
}

export const reports: Report[] = [
  {
    key: 'sales',
    usesPeriod: true,
    totals: true,
    load: async (tx, options) => (await salesByMonth(tx, options)).map((row) => ({ ...row, month: row.month.split('-').reverse().join('/') })),
    columns: [
      { key: 'month', label: 'month', type: 'text', width: 12 },
      { key: 'documents', label: 'documents', type: 'number', width: 12 },
      { key: 'sales', label: 'sales', type: 'money' },
      { key: 'credits', label: 'credits', type: 'money' },
      { key: 'net', label: 'net', type: 'money' },
      { key: 'tax', label: 'tax', type: 'money' }
    ]
  },
  {
    key: 'vat',
    usesPeriod: true,
    totals: true,
    // The figures of the VAT return: taxable amounts and VAT for each category and rate.
    load: async (tx, options) => {
      const part = (column: unknown, kind: string) => sum(sql`case when ${invoices.kind} = ${kind} then ${column} else 0 end`);
      const rows = await tx
        .select({
          category: invoiceTaxes.category,
          rate: invoiceTaxes.rate,
          sales: part(invoiceTaxes.taxableBase, 'invoice'),
          salesTax: part(invoiceTaxes.taxBase, 'invoice'),
          credits: sql<number>`-${part(invoiceTaxes.taxableBase, 'credit_note')}`.mapWith(Number),
          creditsTax: sql<number>`-${part(invoiceTaxes.taxBase, 'credit_note')}`.mapWith(Number),
          net: sum(signed(invoiceTaxes.taxableBase)),
          tax: sum(signed(invoiceTaxes.taxBase))
        })
        .from(invoiceTaxes)
        .innerJoin(invoices, eq(invoices.id, invoiceTaxes.invoiceId))
        .where(inPeriod(options))
        .groupBy(invoiceTaxes.category, invoiceTaxes.rate)
        .orderBy(desc(invoiceTaxes.rate), invoiceTaxes.category);
      return rows.map((row) => ({ ...row, rate: `${trimDecimal(row.rate)}%` }));
    },
    columns: [
      { key: 'category', label: 'category', type: 'text', width: 24 },
      { key: 'rate', label: 'rate', type: 'text', width: 10 },
      { key: 'sales', label: 'sales', type: 'money' },
      { key: 'salesTax', label: 'salesTax', type: 'money' },
      { key: 'credits', label: 'credits', type: 'money' },
      { key: 'creditsTax', label: 'creditsTax', type: 'money' },
      { key: 'net', label: 'net', type: 'money' },
      { key: 'tax', label: 'tax', type: 'money' }
    ]
  },
  {
    key: 'aging',
    usesPeriod: false,
    totals: true,
    load: async (tx, { ctx, limit }) => {
      const today = todayIn(ctx.org.timezone);
      const late = sql`(${today}::date - coalesce(${invoices.dueDate}, ${today}::date))`;
      const bucket = (condition: unknown) => sql<number>`coalesce(sum(${balanceBase}) filter (where ${condition}), 0)::bigint`.mapWith(Number);
      const rows = await tx
        .select({
          customerId: customers.id,
          name: customers.name,
          nameEn: customers.nameEn,
          current: bucket(sql`${late} <= 0`),
          d30: bucket(sql`${late} between 1 and 30`),
          d60: bucket(sql`${late} between 31 and 60`),
          older: bucket(sql`${late} > 60`),
          total: sum(balanceBase)
        })
        .from(invoices)
        .innerJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id))
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .where(sql`${invoiceBalances.balance} > 0`)
        .groupBy(customers.id)
        .orderBy(sql`sum(${balanceBase}) desc`, customers.id)
        .limit(limit);
      return rows.map(({ nameEn, ...row }) => ({ ...row, name: localName({ name: row.name, nameEn }, ctx.locale) }));
    },
    columns: [
      { key: 'name', label: 'customer', type: 'text', width: 34 },
      { key: 'current', label: 'current', type: 'money' },
      { key: 'd30', label: 'd30', type: 'money' },
      { key: 'd60', label: 'd60', type: 'money' },
      { key: 'older', label: 'older', type: 'money' },
      { key: 'total', label: 'owed', type: 'money' }
    ]
  },
  {
    key: 'customers',
    usesPeriod: true,
    load: async (tx, { ctx, limit, ...period }) => {
      const rows = await tx
        .select({
          customerId: customers.id,
          name: customers.name,
          nameEn: customers.nameEn,
          documents: sql<number>`count(*) filter (where ${invoices.kind} = 'invoice')::int`,
          net: sum(signed(net))
        })
        .from(invoices)
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .where(inPeriod(period))
        .groupBy(customers.id)
        .orderBy(sql`sum(${signed(net)}) desc`, customers.id)
        .limit(limit);
      return rows.map(({ nameEn, ...row }) => ({ ...row, name: localName({ name: row.name, nameEn }, ctx.locale) }));
    },
    columns: [
      { key: 'name', label: 'customer', type: 'text', width: 34 },
      { key: 'documents', label: 'documents', type: 'number', width: 12 },
      { key: 'net', label: 'net', type: 'money' }
    ]
  },
  {
    key: 'products',
    usesPeriod: true,
    // Before the discount on the whole document, which belongs to no single line.
    load: async (tx, { ctx, limit, ...period }) => {
      const name = sql<string>`${ctx.locale === 'en' ? sql`coalesce(${invoiceLines.nameEn}, ${invoiceLines.name})` : invoiceLines.name}`;
      const line = sql`round(${invoiceLines.net} * ${invoices.exchangeRate} * power(10::numeric, app.currency_exponent(${invoices.baseCurrency}) - app.currency_exponent(${invoices.currency})))`;
      const rows = await tx
        .select({
          name: sql<string>`min(${name})`,
          quantity: sql<string>`sum(${signed(invoiceLines.quantity)})::text`,
          unit: invoiceLines.unit,
          net: sum(signed(line))
        })
        .from(invoiceLines)
        .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
        .where(inPeriod(period))
        .groupBy(sql`coalesce(${invoiceLines.productId}::text, ${invoiceLines.name})`, invoiceLines.unit)
        .orderBy(sql`sum(${signed(line)}) desc`, sql`min(${name})`)
        .limit(limit);
      return rows.map((row) => ({ ...row, quantity: Number(row.quantity) }));
    },
    columns: [
      { key: 'name', label: 'product', type: 'text', width: 34 },
      { key: 'quantity', label: 'quantity', type: 'number', width: 12 },
      { key: 'unit', label: 'unit', type: 'text', width: 12 },
      { key: 'net', label: 'lines', type: 'money' }
    ]
  }
];

/** The same columns for Excel, with amounts as decimals. */
export const excelColumns = (report: Report, currency: string): ExportColumn<ReportRow>[] =>
  report.columns.map((column) => ({
    label: `reports.columns.${column.label}`,
    type: column.type,
    width: column.width,
    value: (row) => (column.type === 'money' ? Number(minorToDecimal(row[column.key] as number, currencyExponent(currency))) : row[column.key])
  }));
