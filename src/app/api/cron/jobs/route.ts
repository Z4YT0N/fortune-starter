import { timingSafeEqual } from 'node:crypto';
import { env } from '@/config/env';
import { definePublicRoute } from '@/core/context/define-route';
import { AppError } from '@/core/errors';
import { runDueJobs } from '@/core/jobs/jobs';
import { jobDefinitions, schedules } from '@/core/jobs/registry';
import { enqueueDueSchedules } from '@/core/jobs/schedule';

export const maxDuration = 60;

/** Runs due jobs where no process stays alive to do it. Call it every minute with the secret. */
export const GET = definePublicRoute({ because: 'the caller sends CRON_SECRET' }, async ({ request }) => {
  const expected = Buffer.from(`Bearer ${env().CRON_SECRET ?? ''}`);
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  if (!env().CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) throw new AppError('forbidden');
  await enqueueDueSchedules(schedules);
  return Response.json({ ran: await runDueJobs(jobDefinitions, { maxSeconds: 45 }) });
});
