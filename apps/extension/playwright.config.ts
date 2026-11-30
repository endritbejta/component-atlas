import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Only specs: e2e/bench holds Vitest unit tests of the benchmark's pure parts.
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  workers: 1, // each test launches its own Chromium with the extension
  reporter: 'list',
});
