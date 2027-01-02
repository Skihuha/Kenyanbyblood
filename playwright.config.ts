import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', testIgnore: process.env.SKIP ? new RegExp(`(${process.env.SKIP})\\.spec`) : [], workers: 4, fullyParallel: false, retries: 0, timeout: 60_000, expect: { timeout: 10_000 }, reporter: [['list']],
  use: { actionTimeout: 8_000, baseURL: 'http://localhost:8090', trace: 'off', viewport: { width: 390, height: 844 }, locale: 'en-KE', timezoneId: 'Africa/Nairobi' },
  webServer: { command: 'npm run build && node --import tsx scripts/e2e-server.ts', url: 'http://localhost:8090/healthz', reuseExistingServer: false, timeout: 180_000 },
});
