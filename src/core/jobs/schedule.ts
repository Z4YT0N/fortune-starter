import 'server-only';
import { withContext, type Tx } from '../db/client';
import { organisations } from '../organisations/schema';
import { todayIn } from '@/lib/dates';
import { enqueue, type JobDefinition } from './jobs';

/**
 * Work that happens once a day for every organisation, at an hour of its own time zone. A schedule that
 * writes to customers must ask a setting that is off by default: a new daily job should never surprise
 * a client's customers on the day it is deployed.
 */
export type DailySchedule = {
  key: string;
  /** Hour of the day, 0 to 23. */
  hour: number;
  job: JobDefinition;
  enabled?: (tx: Tx, orgId: string) => Promise<boolean>;
};

const hourIn = (timeZone: string, now: Date) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(now));

/** Safe to call as often as you like, from several servers: the day is part of the idempotency key. */
export async function enqueueDueSchedules(schedules: DailySchedule[], now = new Date()) {
  const orgs = await withContext({ system: true }, (tx) =>
    tx.select({ id: organisations.id, timezone: organisations.timezone }).from(organisations)
  );
  for (const org of orgs) {
    for (const schedule of schedules) {
      if (hourIn(org.timezone, now) < schedule.hour) continue;
      const day = todayIn(org.timezone, now);
      await withContext({ system: true, orgId: org.id }, async (tx) => {
        if (schedule.enabled && !(await schedule.enabled(tx, org.id))) return;
        await enqueue(tx, schedule.job, { day }, { orgId: org.id, key: `${schedule.key}:${org.id}:${day}` });
      });
    }
  }
}
