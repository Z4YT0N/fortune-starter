import 'server-only';
import { count, inArray } from 'drizzle-orm';
import { defineList } from '../lists/define-list';
import { jobs } from './schema';

export const JOB_STATUSES = ['queued', 'running', 'done', 'dead'] as const;

export const jobsList = defineList({
  key: 'jobs',
  permission: 'jobs.manage',
  id: jobs.id,
  sortable: { createdAt: jobs.createdAt, runAt: jobs.runAt },
  defaultSort: '-createdAt',
  search: jobs.type,
  filters: {
    status: (values) => {
      const known = JOB_STATUSES.filter((status) => values.includes(status));
      return known.length ? inArray(jobs.status, known) : undefined;
    }
  },
  rows: (tx, { where, orderBy, limit, offset }) =>
    tx
      .select({
        id: jobs.id,
        type: jobs.type,
        status: jobs.status,
        attempts: jobs.attempts,
        maxAttempts: jobs.maxAttempts,
        lastError: jobs.lastError,
        runAt: jobs.runAt,
        createdAt: jobs.createdAt
      })
      .from(jobs)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
  count: async (tx, where) => (await tx.select({ n: count() }).from(jobs).where(where))[0].n,
  export: [
    { label: 'jobs.type', value: (row) => row.type, width: 28 },
    { label: 'jobs.status', value: (row, text) => text(`jobs.statuses.${row.status}`), width: 12 },
    { label: 'jobs.attempts', value: (row) => row.attempts, type: 'number', width: 10 },
    { label: 'jobs.error', value: (row) => row.lastError, width: 60 }
  ]
});
export type JobRow = Awaited<ReturnType<typeof jobsList.rows>>[number];
