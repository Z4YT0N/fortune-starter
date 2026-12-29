import { afterAll, inject } from 'vitest';

process.env.DATABASE_URL = inject('appUrl');
process.env.APP_URL = 'http://localhost:3000';
process.env.AUTH_SECRET = 'test-secret-test-secret-test-secret-test';
process.env.LOG_LEVEL = 'silent';
process.env.STORAGE_DIR = '.data/test-files';

afterAll(async () => {
  const { closeDb } = await import('@/core/db/client');
  await closeDb();
  const { closeOwner } = await import('./helpers');
  await closeOwner();
});
