import { defineConfig } from 'vitest/config';

process.loadEnvFile('.env.test'); // throwaway test DB + test JWT secret (see .env.test)

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/**/*.e2e.test.ts'],
    fileParallelism: false, // all e2e files share one database
    testTimeout: 20_000,
  },
});
