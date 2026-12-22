import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { projects: [
  { test: { name: 'unit', include: ['packages/**/*.unit.test.ts', 'apps/**/*.unit.test.{ts,tsx}'] } },
  { test: { name: 'api', include: ['apps/server/test/*.api.test.ts'], globalSetup: ['apps/server/test/setup.ts'], fileParallelism: true, testTimeout: 30_000, hookTimeout: 60_000 } },
] } });
