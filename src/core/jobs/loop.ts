import 'server-only';
import { log } from '../log';
import { runDueJobs } from './jobs';
import { jobDefinitions, schedules } from './registry';
import { enqueueDueSchedules } from './schedule';

const TICK_MS = 5_000;
const SCHEDULE_EVERY = 12; // ticks: once a minute

const globals = globalThis as { __jobLoop?: NodeJS.Timeout };

/**
 * Runs jobs inside the web server. One process does everything on a small VPS; several processes are
 * fine too, because each job is claimed by exactly one of them.
 */
export function startJobLoop() {
  if (globals.__jobLoop) return;
  let busy = false;
  let ticks = 0;
  globals.__jobLoop = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (ticks++ % SCHEDULE_EVERY === 0) await enqueueDueSchedules(schedules);
      await runDueJobs(jobDefinitions);
    } catch (error) {
      log.error({ err: error }, 'job loop failed');
    } finally {
      busy = false;
    }
  }, TICK_MS);
  globals.__jobLoop.unref();
}
