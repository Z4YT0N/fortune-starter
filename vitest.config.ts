import path from 'node:path';
import { defineConfig } from 'vitest/config';

const alias = {
  '@': path.resolve(import.meta.dirname, 'src'),
  '@tests': path.resolve(import.meta.dirname, 'tests'),
  // `server-only` throws outside a React server build. Tests run in plain Node.
  'server-only': path.resolve(import.meta.dirname, 'tests/empty.ts')
};
const resolve = { alias };
// Tests of the platform are in tests/. A module keeps its own in src/modules/<module>/tests, so they leave with it.
const files = (kind: string) => [`tests/${kind}/**/*.test.ts`, `src/modules/*/tests/*.${kind}.test.ts`];

export default defineConfig({
  test: {
    // groupOrder: the groups run one after the other, each with its own number of workers.
    projects: [
      { resolve, test: { name: 'unit', include: files('unit'), sequence: { groupOrder: 0 } } },
      {
        resolve,
        test: {
          name: 'integration',
          include: files('integration'),
          globalSetup: 'tests/integration/global-setup.ts',
          setupFiles: 'tests/integration/setup.ts',
          testTimeout: 30_000,
          hookTimeout: 120_000,
          // One database, separate organisations: files can run side by side. Few of them, to keep the
          // number of connections low.
          maxWorkers: 2,
          sequence: { groupOrder: 1 }
        }
      },
      {
        resolve,
        test: {
          name: 'e2e',
          include: files('e2e'),
          globalSetup: 'tests/e2e/global-setup.ts',
          testTimeout: 90_000,
          hookTimeout: 180_000,
          maxWorkers: 1,
          sequence: { groupOrder: 2 }
        }
      }
    ]
  }
});
