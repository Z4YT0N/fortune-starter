import path from 'node:path';
import { defineConfig } from 'vitest/config';

const alias = {
  '@': path.resolve(import.meta.dirname, 'src'),
  // `server-only` throws outside a React server build. Tests run in plain Node.
  'server-only': path.resolve(import.meta.dirname, 'tests/empty.ts')
};

export default defineConfig({
  test: {
    projects: [
      // groupOrder: the groups run one after the other, each with its own number of workers.
      { resolve: { alias }, test: { name: 'unit', include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'], sequence: { groupOrder: 0 } } },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: 'tests/integration/global-setup.ts',
          setupFiles: 'tests/integration/setup.ts',
          testTimeout: 30_000,
          hookTimeout: 120_000,
          // One database, separate organisations: files can run side by side, but this laptop-friendly
          // limit keeps the connection count low.
          maxWorkers: 2,
          sequence: { groupOrder: 1 }
        }
      },
      {
        resolve: { alias },
        test: {
          name: 'e2e',
          include: ['tests/e2e/**/*.test.ts'],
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
