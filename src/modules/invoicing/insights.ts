import 'server-only';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import { monthStart } from '@/lib/dates';
import { invoiceBalances, invoices, payments } from './schema';

/** An open balance in the currency of the books. */
export const balanceBase = sql<number>`round(${invoiceBalances.balance} * ${invoices.exchangeRate}
  * power(10::numeric, app.currency_exponent(${invoices.baseCurrency}) - app.currency_exponent(${invoices.currency})))`;

/** A credit note takes away from sales and VAT. */
export const signed = (column: unknown) => sql<number>`(case when ${invoices.kind} = 'credit_note' then -1 else 1 end) * ${column}`;
export const sum = (value: unknown) => sql<number>`coalesce(sum(${value}), 0)::bigint`.mapWith(Number);

/** What customers owe, by how late it is. */
export async function receivables(tx: Tx, today: string, customerId?: string) {
  const late = sql`(${today}::date - coalesce(${invoices.dueDate}, ${today}::date))`;
  const bucket = (condition: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${balanceBase}) filter (where ${condition}), 0)::bigint`.mapWith(Number);
  const [row] = await tx
    .select({
      current: bucket(sql`${late} <= 0`),
      d30: bucket(sql`${late} between 1 and 30`),
      d60: bucket(sql`${late} between 31 and 60`),
      older: bucket(sql`${late} > 60`)
    })
    .from(invoices)
    .innerJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id))
    .where(and(sql`${invoiceBalances.balance} > 0`, customerId ? eq(invoices.customerId, customerId) : undefined));
  return row;
}
export type Receivables = Awaited<ReturnType<typeof receivables>>;

export async function headline(tx: Tx, today: string) {
  const month = monthStart(today);
  const sales = async (from: string, to: string) =>
    (
      await tx
        .select({ total: sum(sql`${signed(sql`(${invoices.totalBase} - ${invoices.taxTotalBase})`)}`) })
        .from(invoices)
        .where(and(eq(invoices.status, 'issued'), gte(invoices.issueDate, from), lt(invoices.issueDate, to)))
    )[0].total;
  const [collected] = await tx
    .select({
      total: sum(sql`(case when ${payments.kind} = 'refund' then -1 else 1 end) * round(${payments.amount} * ${invoices.exchangeRate}
        * power(10::numeric, app.currency_exponent(${invoices.baseCurrency}) - app.currency_exponent(${invoices.currency})))`)
    })
    .from(payments)
    .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
    .where(and(sql`${payments.voidedAt} is null`, gte(payments.paidOn, month), lt(payments.paidOn, monthStart(today, 1))));
  const [drafts] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(invoices)
    .where(eq(invoices.status, 'draft'));
  return {
    thisMonth: await sales(month, monthStart(today, 1)),
    lastMonth: await sales(monthStart(today, -1), month),
    collected: collected.total,
    drafts: drafts.count
  };
}

/** Sales before VAT for each of the last months, oldest first, with zero for quiet months. */
export async function monthlySales(tx: Tx, today: string, months = 12) {
  const from = monthStart(today, 1 - months);
  const rows = await tx
    .select({
      month: sql<string>`to_char(${invoices.issueDate}, 'YYYY-MM')`,
      sales: sum(signed(sql`(${invoices.totalBase} - ${invoices.taxTotalBase})`)),
      tax: sum(signed(invoices.taxTotalBase))
    })
    .from(invoices)
    .where(and(eq(invoices.status, 'issued'), gte(invoices.issueDate, from)))
    .groupBy(sql`1`);
  const found = new Map(rows.map((row) => [row.month, row]));
  return Array.from({ length: months }, (_, index) => {
    const month = monthStart(from, index).slice(0, 7);
    return found.get(month) ?? { month, sales: 0, tax: 0 };
  });
}

export const latestInvoices = (tx: Tx, limit: number, customerId?: string) =>
  tx
    .select({
      id: invoices.id,
      kind: invoices.kind,
      status: invoices.status,
      number: invoices.number,
      buyer: invoices.buyer,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      total: invoices.total,
      currency: invoices.currency,
      paymentStatus: invoiceBalances.paymentStatus
    })
    .from(invoices)
    .leftJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id))
    .where(and(eq(invoices.status, 'issued'), customerId ? eq(invoices.customerId, customerId) : undefined))
    .orderBy(desc(invoices.issueSeq))
    .limit(limit);
