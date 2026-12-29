import 'server-only';
import { and, count, eq, gte, inArray, isNotNull, isNull, lt, lte, or, type SQL } from 'drizzle-orm';
import { defineList } from '@/core/lists/define-list';
import { formatDay, isDay, todayIn } from '@/lib/dates';
import { currencyExponent, minorToDecimal } from '@/lib/money';
import type { QuotationState } from './input';
import { quotations } from './schema';

/** `expired` and `converted` are not stored: the first depends on the day, the second on the invoice. */
export function quotationState(row: { status: string; validUntil: string; convertedInvoiceId: string | null }, today: string): QuotationState {
  if (row.convertedInvoiceId) return 'converted';
  if ((row.status === 'draft' || row.status === 'sent') && row.validUntil < today) return 'expired';
  return row.status as QuotationState;
}

const condition = (state: string, today: string): SQL | undefined => {
  const open = isNull(quotations.convertedInvoiceId);
  switch (state) {
    case 'converted':
      return isNotNull(quotations.convertedInvoiceId);
    case 'expired':
      return and(open, inArray(quotations.status, ['draft', 'sent']), lt(quotations.validUntil, today));
    case 'draft':
    case 'sent':
      return and(open, eq(quotations.status, state), gte(quotations.validUntil, today));
    case 'accepted':
    case 'rejected':
      return and(open, eq(quotations.status, state));
    default:
      return undefined;
  }
};

export const quotationsList = defineList({
  key: 'quotations',
  permission: 'quotations.read',
  id: quotations.id,
  sortable: {
    number: quotations.seq,
    issueDate: quotations.issueDate,
    validUntil: quotations.validUntil,
    total: quotations.total,
    createdAt: quotations.createdAt
  },
  defaultSort: '-createdAt',
  search: quotations.searchText,
  filters: {
    state: (values, ctx) => or(...values.map((value) => condition(value, todayIn(ctx.org.timezone)))),
    from: ([value]) => (isDay(value) ? gte(quotations.issueDate, value) : undefined),
    to: ([value]) => (isDay(value) ? lte(quotations.issueDate, value) : undefined)
  },
  rows: async (tx, { where, orderBy, limit, offset }, ctx) => {
    const today = todayIn(ctx.org.timezone);
    const rows = await tx
      .select({
        id: quotations.id,
        number: quotations.number,
        status: quotations.status,
        buyer: quotations.buyer,
        issueDate: quotations.issueDate,
        validUntil: quotations.validUntil,
        total: quotations.total,
        currency: quotations.currency,
        convertedInvoiceId: quotations.convertedInvoiceId
      })
      .from(quotations)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);
    return rows.map((row) => ({ ...row, state: quotationState(row, today) }));
  },
  count: async (tx, where) => (await tx.select({ n: count() }).from(quotations).where(where))[0].n,
  export: [
    { label: 'quotations.fields.number', value: (row) => row.number, width: 20 },
    { label: 'quotations.fields.customer', value: (row) => row.buyer.name, width: 32 },
    { label: 'quotations.fields.issueDate', value: (row) => formatDay(row.issueDate), width: 14 },
    { label: 'quotations.fields.validUntil', value: (row) => formatDay(row.validUntil), width: 14 },
    { label: 'quotations.fields.currency', value: (row) => row.currency, width: 8 },
    { label: 'quotations.fields.total', value: (row) => Number(minorToDecimal(row.total, currencyExponent(row.currency))), type: 'money', width: 16 }
  ]
});
export type QuotationRow = Awaited<ReturnType<typeof quotationsList.rows>>[number];
