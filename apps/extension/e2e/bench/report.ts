import { z } from 'zod';
import { summarise, type Summary } from './stats';

/*
 * The benchmark's results file, fixtures/bench/*.json. Versioned like the
 * export: a change to its shape bumps BENCH_REPORT_VERSION, and a reference
 * of another version is reported, not compared.
 */
export const BENCH_REPORT_VERSION = 1;

/** The plan's §10 budgets: a scan's end-to-end median by page size, and the longest task anywhere. */
export const SCAN_BUDGETS = {
  /** Up to this many elements, a scan takes under `ms` (median of the runs). */
  bySize: [
    { maxElements: 5_000, ms: 2_000 },
    { maxElements: 20_000, ms: 6_000 },
  ],
  longTaskMs: 50,
} as const;

/** The time budget for a page of `elements`; null above the largest size the plan sets one for. */
export function scanBudgetMs(elements: number): number | null {
  return SCAN_BUDGETS.bySize.find(({ maxElements }) => elements <= maxElements)?.ms ?? null;
}

const ms = z.number().nonnegative();

export const STAGES = [
  'extract',
  'stabilise',
  'structure',
  'styles',
  'transfer',
  'analyse',
  'engine',
  'render',
] as const;
export type Stage = (typeof STAGES)[number];

/** One scan, as the panel's `component-atlas:scan` measure and the long-task observers saw it. */
export const benchRunSchema = z.object({
  /** Click to the inventory's first painted frame. */
  totalMs: ms,
  stages: z.object(Object.fromEntries(STAGES.map((stage) => [stage, ms])) as Record<Stage, typeof ms>),
  /** The longest task on the page's main thread during the scan that the scan is held responsible for. */
  pageLongestTaskMs: ms,
  /** The longest task during the scan that the page's own scripts account for (corpus pages). */
  pageOwnLongestTaskMs: ms,
  /** The longest task on the panel's main thread during the scan. */
  panelLongestTaskMs: ms,
});
export type BenchRun = z.infer<typeof benchRunSchema>;

const summarySchema = z.object({ runs: z.number().int().positive(), median: ms, p95: ms, min: ms, max: ms });

export const scenarioResultSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['synthetic', 'corpus']),
  /** The page as loaded: a synthetic file and its query, or a corpus page's URL (replayed from its archive). */
  url: z.string().min(1),
  /** SHA-256 of the corpus page's archive: results compare only on the same recording. */
  archiveSha256: z.string().nullable(),
  /** Elements in the document (`*`), and nodes in the snapshot. */
  elements: z.number().int().nonnegative(),
  nodes: z.number().int().nonnegative(),
  runs: z.array(benchRunSchema).min(1),
  summary: z.object({
    totalMs: summarySchema,
    stages: z.object(
      Object.fromEntries(STAGES.map((stage) => [stage, summarySchema])) as Record<
        Stage,
        typeof summarySchema
      >,
    ),
    pageLongestTaskMs: ms,
    panelLongestTaskMs: ms,
  }),
  budget: z.object({ totalMs: ms.nullable(), longTaskMs: ms }),
  /** Why the scenario misses its budget; empty when it meets it. */
  failures: z.array(z.string()),
});
export type ScenarioResult = z.infer<typeof scenarioResultSchema>;

export const machineSchema = z.object({
  /** Free text: which machine this is, e.g. "reference laptop". */
  label: z.string(),
  platform: z.string(),
  osRelease: z.string(),
  arch: z.string(),
  cpu: z.string(),
  cores: z.number().int().positive(),
  memoryGb: z.number().positive(),
  node: z.string(),
  browser: z.string(),
});
export type Machine = z.infer<typeof machineSchema>;

export const benchReportSchema = z.object({
  schema: z.literal('component-atlas/bench'),
  version: z.literal(BENCH_REPORT_VERSION),
  recordedAt: z.iso.datetime(),
  /** `git describe --always --dirty` of the measured build. */
  revision: z.string(),
  machine: machineSchema,
  runsPerScenario: z.number().int().positive(),
  scenarios: z.array(scenarioResultSchema),
});
export type BenchReport = z.infer<typeof benchReportSchema>;

export interface ScenarioInput {
  id: string;
  kind: ScenarioResult['kind'];
  url: string;
  archiveSha256: string | null;
  elements: number;
  nodes: number;
  /**
   * The size the budget is chosen by, when it is not `elements`: a generated
   * page is built to about a size (5,000 elements) and lands a little over it.
   */
  sizeClass?: number;
  runs: BenchRun[];
}

/** Summarises a scenario's runs and judges them against the plan's budgets. */
export function scenarioResult(input: ScenarioInput): ScenarioResult {
  const { runs } = input;
  const totalMs = summarise(runs.map((run) => run.totalMs));
  const stages = Object.fromEntries(
    STAGES.map((stage) => [stage, summarise(runs.map((run) => run.stages[stage]))]),
  ) as Record<Stage, Summary>;
  const pageLongestTaskMs = Math.max(...runs.map((run) => run.pageLongestTaskMs));
  const panelLongestTaskMs = Math.max(...runs.map((run) => run.panelLongestTaskMs));
  const { sizeClass, ...scenario } = input;
  const budget = {
    totalMs: scanBudgetMs(sizeClass ?? input.elements),
    longTaskMs: SCAN_BUDGETS.longTaskMs,
  };

  const failures: string[] = [];
  if (budget.totalMs !== null && totalMs.median >= budget.totalMs)
    failures.push(`median ${round(totalMs.median)} ms is not under ${budget.totalMs} ms`);
  if (pageLongestTaskMs > budget.longTaskMs)
    failures.push(`a ${round(pageLongestTaskMs)} ms task on the page (budget ${budget.longTaskMs} ms)`);
  if (panelLongestTaskMs > budget.longTaskMs)
    failures.push(`a ${round(panelLongestTaskMs)} ms task in the panel (budget ${budget.longTaskMs} ms)`);

  return {
    ...scenario,
    summary: { totalMs, stages, pageLongestTaskMs, panelLongestTaskMs },
    budget,
    failures,
  };
}

export interface Comparison {
  id: string;
  /** Null when the reference has no such scenario, or ran it on another recording. */
  referenceMedianMs: number | null;
  medianMs: number;
  /** (current − reference) / reference; null without a comparable reference. */
  change: number | null;
}

/** Each scenario's median against the reference run's, where both ran the same page. */
export function compareWithReference(current: BenchReport, reference: BenchReport): Comparison[] {
  return current.scenarios.map((scenario) => {
    const before = reference.scenarios.find(
      (candidate) => candidate.id === scenario.id && candidate.archiveSha256 === scenario.archiveSha256,
    );
    const medianMs = scenario.summary.totalMs.median;
    const referenceMedianMs = before?.summary.totalMs.median ?? null;
    return {
      id: scenario.id,
      referenceMedianMs,
      medianMs,
      change: referenceMedianMs ? (medianMs - referenceMedianMs) / referenceMedianMs : null,
    };
  });
}

const round = (value: number) => Math.round(value);
