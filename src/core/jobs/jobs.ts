import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { withContext, type Tx } from '../db/client';
import { log } from '../log';
import { jobs } from './schema';

export type JobDefinition<Schema extends z.ZodType = z.ZodType> = {
  type: string;
  payload: Schema;
  maxAttempts?: number;
  /**
   * Does the work. It can run more than once, because a server may stop after the work and before the
   * result is written: make it safe to repeat. Never put a password, token or sign-in link in a payload;
   * administrators can read the jobs table.
   */
  run: (args: { payload: z.output<Schema>; orgId: string | null; attempt: number }) => Promise<void>;
};

export const defineJob = <Schema extends z.ZodType>(job: JobDefinition<Schema>) => job;

type EnqueueOptions = { orgId: string | null; runAt?: Date; /** Enqueuing the same key again does nothing. */ key?: string };

/** Adds a job inside the caller's transaction: if the business change rolls back, so does the job. */
export async function enqueue<Schema extends z.ZodType>(tx: Tx, job: JobDefinition<Schema>, payload: z.input<Schema>, options: EnqueueOptions) {
  await tx
    .insert(jobs)
    .values({
      type: job.type,
      payload: job.payload.parse(payload),
      orgId: options.orgId,
      runAt: options.runAt,
      idempotencyKey: options.key,
      maxAttempts: job.maxAttempts
    })
    .onConflictDoNothing();
}

const LEASE_SECONDS = 300;
const system = { system: true };

/** 30 seconds, one minute, two, ... at most six hours, with some spread. */
export const retryDelaySeconds = (attempt: number, spread = Math.random()) => Math.round(Math.min(30 * 2 ** (attempt - 1), 21_600) * (0.9 + spread * 0.2));

/** Takes the next due job. Two workers never get the same one: `skip locked` passes over claimed rows. */
async function claim() {
  return withContext(system, async (tx) => {
    // The worker that held it disappeared during its last allowed attempt.
    await tx
      .update(jobs)
      .set({ status: 'dead', claimToken: null, finishedAt: new Date(), lastError: 'The worker stopped before the job finished.' })
      .where(and(eq(jobs.status, 'running'), sql`locked_until < now() and attempts >= max_attempts`));
    const [job] = await tx
      .update(jobs)
      .set({
        status: 'running',
        attempts: sql`attempts + 1`,
        claimToken: randomUUID(),
        lockedUntil: sql`now() + make_interval(secs => ${LEASE_SECONDS})`
      })
      .where(
        eq(
          jobs.id,
          sql`(select id from jobs
               where (status = 'queued' and run_at <= now()) or (status = 'running' and locked_until < now())
               order by run_at limit 1 for update skip locked)`
        )
      )
      .returning();
    return job;
  });
}

async function finish(job: typeof jobs.$inferSelect, result: Partial<typeof jobs.$inferInsert>) {
  // The token proves that this worker still owns the attempt.
  const updated = await withContext(system, (tx) =>
    tx
      .update(jobs)
      .set({ claimToken: null, lockedUntil: null, ...result })
      .where(and(eq(jobs.id, job.id), eq(jobs.claimToken, job.claimToken!)))
      .returning({ id: jobs.id })
  );
  if (!updated.length) log.warn({ job: job.type, id: job.id, attempt: job.attempts }, 'job took longer than its lease and was given to another worker');
  return updated.length > 0;
}

/** Runs due jobs one after another until none is left or the time is up. Returns how many ran. */
export async function runDueJobs(definitions: Map<string, JobDefinition>, options: { maxSeconds?: number } = {}) {
  const stopAt = Date.now() + (options.maxSeconds ?? 50) * 1000;
  let count = 0;
  while (Date.now() < stopAt) {
    const job = await claim();
    if (!job) break;
    count += 1;
    const started = Date.now();
    try {
      const definition = definitions.get(job.type);
      if (!definition) throw new Error(`No code handles jobs of type "${job.type}".`);
      await definition.run({ payload: definition.payload.parse(job.payload), orgId: job.orgId, attempt: job.attempts });
      if (await finish(job, { status: 'done', finishedAt: new Date(), lastError: null }))
        log.info({ job: job.type, id: job.id, attempt: job.attempts, ms: Date.now() - started }, 'job done');
    } catch (error) {
      const dead = job.attempts >= job.maxAttempts || !definitions.has(job.type);
      await finish(job, {
        status: dead ? 'dead' : 'queued',
        finishedAt: dead ? new Date() : null,
        runAt: new Date(Date.now() + retryDelaySeconds(job.attempts) * 1000),
        lastError: (error instanceof Error ? error.message : String(error)).slice(0, 1000)
      });
      log[dead ? 'error' : 'warn']({ err: error, job: job.type, id: job.id, attempt: job.attempts, dead }, 'job failed');
    }
  }
  return count;
}

/** Finished jobs are a log, not an archive. Failed ones stay until somebody deals with them. */
export const deleteOldJobs = (days = 30) =>
  withContext(system, (tx) => tx.delete(jobs).where(and(eq(jobs.status, 'done'), lt(jobs.finishedAt, new Date(Date.now() - days * 86_400_000)))));
