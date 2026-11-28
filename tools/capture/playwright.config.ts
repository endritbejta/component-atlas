import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1, // the performance test measures main-thread time; keep the machine otherwise idle
  reporter: 'list',
});
