import 'server-only';
import { env } from '@/config/env';
import { assertRestrictedRole } from './db/client';
import { startJobLoop } from './jobs/loop';
import { log } from './log';

export async function start() {
  const settings = env();
  await assertRestrictedRole();
  if (settings.JOBS === 'inline') startJobLoop();
  log.info({ jobs: settings.JOBS, email: settings.EMAIL_DRIVER, storage: settings.STORAGE_DRIVER, payments: settings.PAYMENTS_DRIVER }, 'server ready');
}
