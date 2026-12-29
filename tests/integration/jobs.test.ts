import { eq, sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { withContext } from '@/core/db/client';
import { defineJob, enqueue, retryDelaySeconds, runDueJobs, type JobDefinition } from '@/core/jobs/jobs';
import { enqueueDueSchedules } from '@/core/jobs/schedule';
import { jobs } from '@/core/jobs/schema';
import { as, DENIED, expectCode, newMember, newOrg, ownerQuery } from './helpers';

let org: Awaited<ReturnType<typeof newOrg>>;
let ran: string[] = [];
let fail = false;

const work = defineJob({
  type: 'test.work',
  maxAttempts: 3,
  payload: z.object({ name: z.string() }),
  async run({ payload }) {
    if (fail) throw new Error('the other side is down');
    ran.push(payload.name);
  }
});
const known = new Map<string, JobDefinition>([[work.type, work as JobDefinition]]);
const add = (name: string, key?: string) => as(org, (tx) => enqueue(tx, work, { name }, { orgId: org.orgId, key }));
const stored = async () => (await ownerQuery('select * from jobs order by created_at')).rows;
const due = () => ownerQuery(`update jobs set run_at = now() - interval '1 second' where status = 'queued'`);

beforeAll(async () => {
  org = await newOrg();
});
beforeEach(async () => {
  await ownerQuery('delete from jobs');
  ran = [];
  fail = false;
});

describe('background jobs', () => {
  it('run once each when several workers look at the same moment', async () => {
    for (let index = 0; index < 12; index++) await add(`job ${index}`);
    await Promise.all([runDueJobs(known), runDueJobs(known), runDueJobs(known)]);
    expect(ran.toSorted()).toEqual(Array.from({ length: 12 }, (_, index) => `job ${index}`).toSorted());
    expect(await stored()).toHaveLength(12);
  });

  it('are not created when the change they belong to is rolled back, nor twice for one key', async () => {
    await expect(
      as(org, async (tx) => {
        await enqueue(tx, work, { name: 'never' }, { orgId: org.orgId });
        throw new Error('the invoice was not saved');
      })
    ).rejects.toThrow('the invoice was not saved');
    await add('daily', 'key-1');
    await add('daily again', 'key-1');
    await runDueJobs(known);
    expect(ran).toEqual(['daily']);
  });

  it('try again later, a limited number of times, and then wait for a person', async () => {
    fail = true;
    await add('stubborn');
    await runDueJobs(known);
    expect((await stored())[0]).toMatchObject({ status: 'queued', attempts: 1, last_error: 'the other side is down' });
    // Not due yet: nothing happens.
    expect(await runDueJobs(known)).toBe(0);
    await due();
    await runDueJobs(known);
    await due();
    await runDueJobs(known);
    expect((await stored())[0]).toMatchObject({ status: 'dead', attempts: 3 });
    expect(retryDelaySeconds(1, 0.5)).toBe(30);
    expect(retryDelaySeconds(4, 0.5)).toBe(240);
    expect(retryDelaySeconds(50, 0.5)).toBe(21_600);
  });

  it('survive a server that stopped in the middle, without letting it overwrite the next attempt', async () => {
    await add('interrupted');
    const late = '00000000-0000-4000-8000-000000000000';
    await ownerQuery(`update jobs set status = 'running', attempts = 1, claim_token = $1, locked_until = now() - interval '1 minute'`, [late]);
    await runDueJobs(known);
    expect(ran).toEqual(['interrupted']);
    const changed = await withContext({ system: true }, (tx) => tx.update(jobs).set({ status: 'dead' }).where(eq(jobs.claimToken, late)).returning());
    expect(changed).toEqual([]);
    expect((await stored())[0]).toMatchObject({ status: 'done', attempts: 2 });
  });

  it('of a type nobody handles are marked as failed', async () => {
    await add('orphan');
    await runDueJobs(new Map());
    expect((await stored())[0]).toMatchObject({ status: 'dead', last_error: expect.stringContaining('test.work') });
  });

  it('are visible to administrators of the same organisation only', async () => {
    await add('private');
    const member = await newMember(org.orgId, ['customers.read']);
    const other = await newOrg();
    expect(await as(member, (tx) => tx.select().from(jobs))).toEqual([]);
    expect(await as(other, (tx) => tx.select().from(jobs))).toEqual([]);
    expect(await as(org, (tx) => tx.select().from(jobs))).toHaveLength(1);
    await expectCode(
      as(other, (tx) => enqueue(tx, work, { name: 'x' }, { orgId: org.orgId })),
      DENIED
    );
  });
});

describe('daily work', () => {
  it('is added once a day, at the hour of the organisation, and only when it is switched on', async () => {
    const daily = defineJob({ type: 'test.daily', payload: z.object({ day: z.string() }), run: async () => {} }) as JobDefinition;
    let on = true;
    const plan = [{ key: 'test.daily', hour: 9, job: daily, enabled: async () => on }];
    const mine = async () => (await stored()).filter((job) => job.org_id === org.orgId && job.type === 'test.daily');
    // Riyadh is three hours ahead of UTC.
    await enqueueDueSchedules(plan, new Date('2026-05-10T05:59:00Z'));
    expect(await mine()).toHaveLength(0);
    await enqueueDueSchedules(plan, new Date('2026-05-10T06:00:00Z'));
    await enqueueDueSchedules(plan, new Date('2026-05-10T18:00:00Z'));
    expect((await mine()).map((job) => job.payload)).toEqual([{ day: '2026-05-10' }]);
    on = false;
    await enqueueDueSchedules(plan, new Date('2026-05-11T07:00:00Z'));
    expect(await mine()).toHaveLength(1);
  });
});

it('keeps the queue out of reach without an identity', async () => {
  await add('hidden');
  expect(await withContext({}, (tx) => tx.execute(sql`select 1 from jobs`)).then((result) => result.rows)).toEqual([]);
});
