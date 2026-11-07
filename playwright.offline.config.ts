import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './test/browser',
  testMatch: ['offline-plans.spec.ts', 'team-module.spec.ts'],
  webServer: { command: 'node scripts/browser-server.mjs --production', url: 'http://localhost:3100/connexion', reuseExistingServer: false, timeout: 240_000 },
  workers: 1,
  timeout: 90_000,
  use: { baseURL: 'http://localhost:3100', channel: 'chrome', headless: true, viewport: { width: 390, height: 844 }, trace: 'retain-on-failure' },
});
