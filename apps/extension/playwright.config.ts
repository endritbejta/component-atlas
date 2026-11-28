import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 1, // each test launches its own Chromium with the extension
  reporter: 'list',
});
