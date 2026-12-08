import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'server',
          include: ['server/test/**/*.test.ts'],
          environment: 'node',
          // The API tests share one test database.
          fileParallelism: false,
        },
      },
      {
        test: { name: 'web', include: ['web/src/**/*.test.ts', 'shared/src/**/*.test.ts'], environment: 'node' },
      },
    ],
  },
});
