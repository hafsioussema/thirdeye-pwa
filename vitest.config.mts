import { defineConfig } from 'vitest/config';

// Unit tests: no database needed.
process.loadEnvFile('.env.test');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { include: ['src/**/*.test.ts', 'test/routes.test.ts'] },
});
