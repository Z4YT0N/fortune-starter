import 'server-only';
import { count, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { defineList } from '@/core/lists/define-list';
import { addDays, formatDateTime, isDay } from '@/lib/dates';
import { ids } from '@/lib/validation';
import { auditLog } from './schema';

/** Midnight in the organisation's time zone. */
const startOf = (day: string, timeZone: string) => sql`(${day}::date::timestamp at time zone ${timeZone})`;

export const auditList = defineList({
  key: 'audit',
  permission: 'audit.read',
  id: auditLog.id,
  sortable: { createdAt: auditLog.createdAt },
  defaultSort: '-createdAt',
  search: sql`app.normalize_text(${auditLog.actorName} || ' ' || coalesce(${auditLog.actorEmail}, '') || ' ' || coalesce(${auditLog.entityLabel}, ''))`,
  filters: {
    actor: (values) => (ids().safeParse(values).success ? inArray(auditLog.actorId, values) : undefined),
    entity: (values) => inArray(auditLog.entityType, values),
    record: ([value]) => (value ? eq(auditLog.entityId, value) : undefined),
    from: ([value], ctx) => (isDay(value) ? gte(auditLog.createdAt, startOf(value, ctx.org.timezone)) : undefined),
    to: ([value], ctx) => (isDay(value) ? lt(auditLog.createdAt, startOf(addDays(value, 1), ctx.org.timezone)) : undefined)
  },
  rows: async (tx, { where, orderBy, limit, offset }, ctx) => {
    const rows = await tx
      .select()
      .from(auditLog)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);
    return rows.map((row) => ({ ...row, id: String(row.id), time: formatDateTime(row.createdAt, ctx.org.timezone, true) }));
  },
  count: async (tx, where) => (await tx.select({ n: count() }).from(auditLog).where(where))[0].n,
  export: [
    { label: 'audit.time', value: (row) => row.time, width: 20 },
    { label: 'audit.who', value: (row) => row.actorName, width: 24 },
    { label: 'team.email', value: (row) => row.actorEmail, width: 28 },
    { label: 'audit.what', value: (row, text) => text(`audit.actions.${row.action}`), width: 28 },
    { label: 'audit.record', value: (row) => row.entityLabel, width: 30 },
    { label: 'audit.changes', value: (row) => (row.changes ? JSON.stringify(row.changes) : null), width: 60 },
    { label: 'audit.address', value: (row) => row.ipAddress, width: 18 }
  ]
});
export type AuditRow = Awaited<ReturnType<typeof auditList.rows>>[number];
