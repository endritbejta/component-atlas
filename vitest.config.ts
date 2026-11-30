import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/*/src/**/*.test.ts',
      // Pure parts of the browser suites and the benchmark (statistics, attribution, results files).
      'apps/*/e2e/**/*.test.ts',
      'apps/*/scripts/**/*.test.ts',
      'tools/*/src/**/*.test.ts',
    ],
  },
});
