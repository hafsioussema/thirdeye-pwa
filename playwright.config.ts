import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './test/browser',
  testIgnore: 'offline-plans.spec.ts',
  webServer: { command: 'node scripts/browser-server.mjs', url: 'http://localhost:3100/connexion', reuseExistingServer: true, timeout: 120_000 },
  workers: 1,
  timeout: 90_000,
  use: { baseURL: 'http://localhost:3100', channel: 'chrome', headless: true, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure' },
});
