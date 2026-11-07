import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './test/browser',
  testIgnore: ['offline-plans.spec.ts', 'team-module.spec.ts'],
  webServer: { command: 'node scripts/browser-server.mjs', url: 'http://localhost:3100/connexion', reuseExistingServer: true, timeout: 120_000 },
  workers: 1,
  timeout: 120_000,
  // The dev server builds each page and route on its first visit, which can take more than the default 5 s.
  expect: { timeout: 20_000 },
  use: { baseURL: 'http://localhost:3100', channel: 'chrome', headless: true, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure' },
});
