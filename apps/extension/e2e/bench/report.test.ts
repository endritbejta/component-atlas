import { describe, expect, it } from 'vitest';
import {
  BENCH_REPORT_VERSION,
  STAGES,
  benchReportSchema,
  compareWithReference,
  scanBudgetMs,
  scenarioResult,
  type BenchReport,
  type BenchRun,
  type ScenarioInput,
} from './report';

const run = (totalMs: number, tasks: Partial<BenchRun> = {}): BenchRun => ({
  totalMs,
  stages: Object.fromEntries(STAGES.map((stage) => [stage, totalMs / 10])) as BenchRun['stages'],
  pageLongestTaskMs: 0,
  pageOwnLongestTaskMs: 0,
  panelLongestTaskMs: 0,
  ...tasks,
});

const input = (elements: number, runs: BenchRun[], archiveSha256: string | null = null): ScenarioInput => ({
  id: `page-${elements}`,
  kind: 'synthetic',
  url: 'large-page.html',
  archiveSha256,
  elements,
  nodes: elements,
  runs,
});

const report = (scenarios: ScenarioInput[]): BenchReport => ({
  schema: 'component-atlas/bench',
  version: BENCH_REPORT_VERSION,
  recordedAt: '2026-11-30T12:00:00.000Z',
  revision: 'abc1234',
  machine: {
    label: 'test',
    platform: 'darwin',
    osRelease: '25.6.0',
    arch: 'arm64',
    cpu: 'Test CPU',
    cores: 8,
    memoryGb: 16,
    node: 'v22.0.0',
    browser: 'chromium 159',
  },
  runsPerScenario: 5,
  scenarios: scenarios.map(scenarioResult),
});

describe('scan budgets', () => {
  it('follow the plan: under 2 s up to 5,000 elements, under 6 s up to 20,000, none beyond', () => {
    expect(scanBudgetMs(779)).toBe(2000);
    expect(scanBudgetMs(5000)).toBe(2000);
    expect(scanBudgetMs(5001)).toBe(6000);
    expect(scanBudgetMs(20_000)).toBe(6000);
    expect(scanBudgetMs(20_001)).toBeNull();
  });

  it('take a generated page by the size it was built to, not the few elements it went over', () => {
    const result = scenarioResult({ ...input(5056, [run(2100)]), sizeClass: 5000 });

    expect(result.budget.totalMs).toBe(2000);
    expect(result).not.toHaveProperty('sizeClass');
  });

  it('pass a scenario whose median and longest tasks are within budget', () => {
    const result = scenarioResult(input(5000, [run(900), run(2500), run(700), run(800), run(1000)]));

    expect(result.summary.totalMs).toMatchObject({ median: 900, p95: 2500 });
    expect(result.failures).toEqual([]);
  });

  it('say why a scenario fails: a slow median, a long task on the page or in the panel', () => {
    const result = scenarioResult(
      input(5000, [run(2100, { pageLongestTaskMs: 51 }), run(2200, { panelLongestTaskMs: 70 }), run(1900)]),
    );

    expect(result.failures).toEqual([
      'median 2100 ms is not under 2000 ms',
      'a 51 ms task on the page (budget 50 ms)',
      'a 70 ms task in the panel (budget 50 ms)',
    ]);
  });

  it('never blame the scan for a long task the page ran itself', () => {
    expect(scenarioResult(input(800, [run(500, { pageOwnLongestTaskMs: 300 })])).failures).toEqual([]);
  });
});

describe('the results file', () => {
  it('validates against its schema', () => {
    expect(benchReportSchema.parse(report([input(5000, [run(800)])]))).toBeTruthy();
  });

  it('compares medians with a reference recorded on the same page and recording only', () => {
    const reference = report([input(5000, [run(1000)]), input(800, [run(400)], 'sha-old')]);
    const current = report([
      input(5000, [run(800)]),
      input(800, [run(500)], 'sha-new'),
      input(20_000, [run(2000)]),
    ]);

    expect(compareWithReference(current, reference)).toEqual([
      { id: 'page-5000', referenceMedianMs: 1000, medianMs: 800, change: -0.2 },
      { id: 'page-800', referenceMedianMs: null, medianMs: 500, change: null },
      { id: 'page-20000', referenceMedianMs: null, medianMs: 2000, change: null },
    ]);
  });
});
