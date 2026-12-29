import 'server-only';
import { and, count, eq, gte, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { defineList } from '@/core/lists/define-list';
import { currencyExponent, minorToDecimal } from '@/lib/money';
import { isDay, todayIn } from '@/lib/dates';
import { invoiceBalances, invoices, payments } from './schema';

/** What a person calls the state of an invoice. `overdue` is not stored: it depends on the day. */
export const INVOICE_STATES = ['draft', 'unpaid', 'partial', 'overdue', 'paid', 'overpaid', 'credited'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];

type Facts = { status: string; kind: string; dueDate: string | null; paymentStatus: string | null };
export function invoiceState(row: Facts, today: string): InvoiceState | 'issued' {
  if (row.status === 'draft') return 'draft';
  if (row.kind === 'credit_note') return 'issued';
  const status = (row.paymentStatus ?? 'unpaid') as InvoiceState;
  return (status === 'unpaid' || status === 'partial') && row.dueDate && row.dueDate < today ? 'overdue' : status;
}

const open = inArray(invoiceBalances.paymentStatus, ['unpaid', 'partial']);
export const stateCondition = (state: string, today: string): SQL | undefined => {
  switch (state) {
    case 'draft':
      return eq(invoices.status, 'draft');
    case 'overdue':
      return and(open, lt(invoices.dueDate, today));
    case 'unpaid':
    case 'partial':
      return and(eq(invoiceBalances.paymentStatus, state), or(isNull(invoices.dueDate), gte(invoices.dueDate, today)));
    case 'paid':
    case 'overpaid':
    case 'credited':
      return eq(invoiceBalances.paymentStatus, state);
    default:
      return undefined;
  }
};

const money = (value: number, currency: string) => Number(minorToDecimal(value, currencyExponent(currency)));
const uuid = /^[0-9a-f-]{36}$/;

export const invoicesList = defineList({
  key: 'invoices',
  permission: 'invoices.read',
  id: invoices.id,
  sortable: {
    number: invoices.issueSeq,
    issueDate: invoices.issueDate,
    dueDate: invoices.dueDate,
    total: invoices.totalBase,
    balance: invoiceBalances.balance,
    createdAt: invoices.createdAt
  },
  defaultSort: '-createdAt',
  search: invoices.searchText,
  filters: {
    kind: (values) =>
      inArray(
        invoices.kind,
        values.filter((value) => value === 'invoice' || value === 'credit_note')
      ),
    state: (values, ctx) => or(...values.map((value) => stateCondition(value, todayIn(ctx.org.timezone)))),
    from: ([value]) => (isDay(value) ? gte(invoices.issueDate, value) : undefined),
    to: ([value]) => (isDay(value) ? lte(invoices.issueDate, value) : undefined),
    customer: (values) =>
      inArray(
        invoices.customerId,
        values.filter((value) => uuid.test(value))
      )
  },
  rows: async (tx, { where, orderBy, limit, offset }, ctx) => {
    const today = todayIn(ctx.org.timezone);
    const rows = await tx
      .select({
        id: invoices.id,
        kind: invoices.kind,
        status: invoices.status,
        number: invoices.number,
        reference: invoices.reference,
        buyer: invoices.buyer,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        currency: invoices.currency,
        total: invoices.total,
        taxTotal: invoices.taxTotal,
        taxableTotal: invoices.taxableTotal,
        balance: invoiceBalances.balance,
        paymentStatus: invoiceBalances.paymentStatus,
        createdAt: invoices.createdAt
      })
      .from(invoices)
      .leftJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id))
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);
    return rows.map((row) => ({ ...row, state: invoiceState(row, today) }));
  },
  count: async (tx, where) =>
    (await tx.select({ n: count() }).from(invoices).leftJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id)).where(where))[0].n,
  export: [
    { label: 'invoicing.fields.number', value: (row) => row.number, width: 20 },
    { label: 'invoicing.fields.customer', value: (row) => row.buyer.name, width: 32 },
    { label: 'invoicing.fields.state', value: (row, text) => text(`invoicing.states.${row.state}`), width: 14 },
    { label: 'invoicing.fields.issueDate', value: (row) => row.issueDate, type: 'day', width: 14 },
    { label: 'invoicing.fields.dueDate', value: (row) => row.dueDate, type: 'day', width: 14 },
    { label: 'invoicing.fields.currency', value: (row) => row.currency, width: 8 },
    // A credit note takes money away, so it is negative in a column people will add up.
    { label: 'invoicing.fields.taxable', value: (row) => sign(row) * money(row.taxableTotal, row.currency), type: 'money', width: 16 },
    { label: 'invoicing.fields.tax', value: (row) => sign(row) * money(row.taxTotal, row.currency), type: 'money', width: 14 },
    { label: 'invoicing.fields.total', value: (row) => sign(row) * money(row.total, row.currency), type: 'money', width: 16 },
    { label: 'invoicing.fields.balance', value: (row) => (row.balance === null ? null : money(row.balance, row.currency)), type: 'money', width: 16 }
  ]
});
const sign = (row: { kind: string }) => (row.kind === 'credit_note' ? -1 : 1);
export type InvoiceRow = Awaited<ReturnType<typeof invoicesList.rows>>[number];

export const paymentsList = defineList({
  key: 'payments',
  permission: 'invoices.read',
  id: payments.id,
  sortable: { number: payments.seq, paidOn: payments.paidOn, amount: payments.amount, createdAt: payments.createdAt },
  defaultSort: '-createdAt',
  search: sql`(app.normalize_text(${payments.number}) || ' ' || coalesce(app.normalize_text(${payments.reference}), '') || ' ' || ${invoices.searchText})`,
  filters: {
    kind: (values) =>
      inArray(
        payments.kind,
        values.filter((value) => value === 'payment' || value === 'refund')
      ),
    method: (values) => inArray(payments.method, values as (typeof payments.method.enumValues)[number][]),
    from: ([value]) => (isDay(value) ? gte(payments.paidOn, value) : undefined),
    to: ([value]) => (isDay(value) ? lte(payments.paidOn, value) : undefined)
  },
  rows: (tx, { where, orderBy, limit, offset }) =>
    tx
      .select({
        id: payments.id,
        number: payments.number,
        kind: payments.kind,
        amount: payments.amount,
        currency: payments.currency,
        method: payments.method,
        paidOn: payments.paidOn,
        reference: payments.reference,
        voidedAt: payments.voidedAt,
        invoiceId: payments.invoiceId,
        invoiceNumber: invoices.number,
        buyer: invoices.buyer
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
  count: async (tx, where) => (await tx.select({ n: count() }).from(payments).innerJoin(invoices, eq(invoices.id, payments.invoiceId)).where(where))[0].n,
  export: [
    { label: 'invoicing.fields.receipt', value: (row) => row.number, width: 18 },
    { label: 'invoicing.fields.paidOn', value: (row) => row.paidOn, type: 'day', width: 14 },
    { label: 'invoicing.fields.number', value: (row) => row.invoiceNumber, width: 20 },
    { label: 'invoicing.fields.customer', value: (row) => row.buyer.name, width: 32 },
    { label: 'invoicing.fields.reference', value: (row) => row.reference, width: 20 },
    { label: 'invoicing.fields.currency', value: (row) => row.currency, width: 8 },
    {
      label: 'invoicing.fields.amount',
      value: (row) => (row.voidedAt ? 0 : (row.kind === 'refund' ? -1 : 1) * money(row.amount, row.currency)),
      type: 'money',
      width: 16
    }
  ]
});
export type PaymentRow = Awaited<ReturnType<typeof paymentsList.rows>>[number];
