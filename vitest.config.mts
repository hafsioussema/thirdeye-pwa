import { defineConfig } from 'vitest/config';

// Unit tests: no database needed.
process.loadEnvFile('.env.test');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { include: ['src/**/*.test.ts', 'test/routes.test.ts', 'test/pwa.test.ts', 'test/design.test.ts', 'test/copy.test.ts'] },
});
