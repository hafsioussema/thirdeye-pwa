import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

if (existsSync('.env.test.local')) process.loadEnvFile('.env.test.local');
process.loadEnvFile('.env.test'); // throwaway test DB + test JWT secret (see .env.test)

const testUri = new URL(process.env.MONGODB_URI ?? '');
if (!testUri.pathname.endsWith('_test')) throw new Error('E2E requires a dedicated database ending in _test');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/**/*.e2e.test.ts'],
    fileParallelism: false, // all e2e files share one database
    testTimeout: 20_000,
  },
});
