import 'server-only';
import { z } from 'zod';
import { moduleServers } from '@/modules/server';
import { deleteAbandonedUploads, deleteStoredFile } from '../files/files';
import { withContext } from '../db/client';
import { deleteOldCounters } from '../rate-limit';
import { defineJob, deleteOldJobs, type JobDefinition } from './jobs';
import type { DailySchedule } from './schedule';
import { sql } from 'drizzle-orm';

/** Nightly housekeeping, per organisation. */
const cleanUp = defineJob({
  type: 'core.cleanup',
  payload: z.object({ day: z.string() }),
  async run({ orgId }) {
    await deleteAbandonedUploads(orgId!);
    await deleteOldJobs();
    await deleteOldCounters();
    await withContext({ system: true, orgId: orgId! }, (tx) =>
      tx.execute(sql`delete from notifications where org_id = ${orgId} and created_at < now() - interval '180 days'`)
    );
  }
});

const all: JobDefinition[] = [cleanUp, deleteStoredFile, ...moduleServers.flatMap((module) => module.jobs ?? [])] as JobDefinition[];

export const jobDefinitions = new Map(all.map((job) => [job.type, job]));
export const schedules: DailySchedule[] = [
  { key: 'core.cleanup', hour: 3, job: cleanUp as JobDefinition },
  ...moduleServers.flatMap((module) => module.schedules ?? [])
];
