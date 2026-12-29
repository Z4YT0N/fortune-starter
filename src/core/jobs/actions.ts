'use server';

import { and, eq } from 'drizzle-orm';
import { id, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { AppError } from '../errors';
import { jobs } from './schema';

/** Gives a failed job a fresh set of attempts. */
export const retryJob = defineAction({ permission: 'jobs.manage', input: z.object({ id: id() }) }, async ({ tx, input, audit }) => {
  const [job] = await tx
    .update(jobs)
    .set({ status: 'queued', attempts: 0, runAt: new Date(), finishedAt: null, lastError: null })
    .where(and(eq(jobs.id, input.id), eq(jobs.status, 'dead')))
    .returning();
  if (!job) throw new AppError('not_found');
  await audit({ action: 'job.retried', entity: { type: 'job', id: job.id, label: job.type } });
});
