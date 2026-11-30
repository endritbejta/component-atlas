import { REPO_ROOT } from '@component-atlas/capture';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  corpusPages,
  launchForCorpus,
  openCorpusPage,
  replayCorpusPage,
  requireArchives,
} from '../support/corpus';
import { ExtensionBrowser } from '../support/extension-browser';
import { SYNTHETIC_DIR, serveFixture } from '../support/fixture-server';
import { BenchError, measureScan, type MeasuredScan, type PageOpener } from './measure-scan';
import {
  BENCH_REPORT_VERSION,
  benchReportSchema,
  compareWithReference,
  scenarioResult,
  type BenchReport,
  type Machine,
  type ScenarioInput,
  type ScenarioResult,
} from './report';

const USAGE = `Usage: pnpm bench [--runs 5] [--only synthetic|corpus|<id>,...] [--label <machine>] [--update-reference]

Scans each page --runs times with the built extension (run \`pnpm build\` first; \`pnpm bench\` does)
and writes fixtures/bench/latest.json. --update-reference also writes fixtures/bench/reference.json,
the committed run later runs compare with. Exits 1 when a scenario misses its budget.`;

const BENCH_DIR = path.join(REPO_ROOT, 'fixtures/bench');
const LATEST = path.join(BENCH_DIR, 'latest.json');
const REFERENCE = path.join(BENCH_DIR, 'reference.json');

/** The plan's two generated sizes: a 5,000- and a 20,000-element page (fixtures/synthetic/large-page.html). */
const SYNTHETIC_SIZES = [
  { id: 'synthetic-5k', elements: 5_000 },
  { id: 'synthetic-20k', elements: 20_000 },
] as const;

interface Options {
  runs: number;
  only: readonly string[] | null;
  label: string;
  updateReference: boolean;
}

/** One page to benchmark: how to get a browser that serves it, and its URL there. */
interface Scenario {
  id: string;
  kind: ScenarioInput['kind'];
  sizeClass?: number;
  archiveSha256: string | null;
  open: () => Promise<{ extension: ExtensionBrowser; url: string; close: () => Promise<void> }>;
  openPage?: PageOpener;
}

function parseOptions(argv: string[]): Options {
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        runs: { type: 'string', default: '5' },
        only: { type: 'string' },
        label: { type: 'string', default: 'unlabelled' },
        'update-reference': { type: 'boolean', default: false },
      },
    });
    const runs = Number(values.runs);
    if (!Number.isInteger(runs) || runs < 1)
      throw new Error(`--runs ${values.runs} is not a positive integer`);
    return {
      runs,
      only: values.only ? values.only.split(',').filter(Boolean) : null,
      label: values.label,
      updateReference: values['update-reference'],
    };
  } catch (error) {
    throw new BenchError('bad_args', error instanceof Error ? error.message : String(error));
  }
}

function scenarios(only: readonly string[] | null): Scenario[] {
  const wanted = (id: string, kind: Scenario['kind']) => !only || only.includes(id) || only.includes(kind);
  const synthetic = SYNTHETIC_SIZES.filter(({ id }) => wanted(id, 'synthetic')).map(
    ({ id, elements }): Scenario => ({
      id,
      kind: 'synthetic',
      sizeClass: elements,
      archiveSha256: null,
      async open() {
        const server = await serveFixture('large-page.html', SYNTHETIC_DIR);
        const extension = await ExtensionBrowser.launch();
        return {
          extension,
          url: `${server.url}large-page.html?elements=${elements}`,
          async close() {
            await extension.close();
            await server.close();
          },
        };
      },
    }),
  );
  const pages = corpusPages().filter((page) => wanted(page.slug, 'corpus'));
  requireArchives(pages);
  const corpus = pages.map((page): Scenario => ({
    id: page.slug,
    kind: 'corpus',
    archiveSha256: page.archive?.sha256 ?? null,
    openPage: openCorpusPage,
    async open() {
      const extension = await launchForCorpus();
      const url = await replayCorpusPage(extension.context, page);
      return { extension, url, close: () => extension.close() };
    },
  }));
  return [...synthetic, ...corpus];
}

/** A fresh browser per scenario; each run reloads the page and opens a fresh panel (a cold engine worker). */
async function runScenario(
  scenario: Scenario,
  runs: number,
): Promise<{ result: ScenarioResult; browser: string }> {
  const { extension, url, close } = await scenario.open();
  try {
    const measured: MeasuredScan[] = [];
    for (let i = 0; i < runs; i++) measured.push(await measureScan(extension, url, scenario.openPage));
    const last = measured.at(-1);
    const result = scenarioResult({
      id: scenario.id,
      kind: scenario.kind,
      url: scenario.kind === 'synthetic' ? new URL(url).pathname.slice(1) + new URL(url).search : url,
      archiveSha256: scenario.archiveSha256,
      elements: last?.elements ?? 0,
      nodes: last?.nodes ?? 0,
      runs: measured.map(({ run }) => run),
      ...(scenario.sizeClass !== undefined && { sizeClass: scenario.sizeClass }),
    });
    return { result, browser: await extension.browserVersion() };
  } finally {
    await close();
  }
}

function machine(label: string, browser: string): Machine {
  return {
    label,
    platform: os.platform(),
    osRelease: os.release(),
    arch: os.arch(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cores: os.cpus().length,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    node: process.version,
    browser,
  };
}

function revision(): string {
  try {
    return execFileSync('git', ['describe', '--always', '--dirty'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'unknown'; // not a git checkout: the report is still useful
  }
}

function readReference(): BenchReport | null {
  if (!fs.existsSync(REFERENCE)) return null;
  const parsed = benchReportSchema.safeParse(JSON.parse(fs.readFileSync(REFERENCE, 'utf8')));
  if (!parsed.success) {
    console.warn(
      `fixtures/bench/reference.json is not a version ${BENCH_REPORT_VERSION} report; not comparing.`,
    );
    return null;
  }
  return parsed.data;
}

const pad = (value: string | number, width: number) => String(value).padStart(width);
const ms = (value: number) => Math.round(value).toLocaleString('en-US');

function print(report: BenchReport, reference: BenchReport | null): void {
  const changes = new Map(
    (reference ? compareWithReference(report, reference) : []).map((comparison) => [
      comparison.id,
      comparison,
    ]),
  );
  console.log(
    `\n${'scenario'.padEnd(20)}${pad('elements', 9)}${pad('median', 8)}${pad('p95', 7)}${pad('budget', 8)}` +
      `  extract (settle+walk+styles) + transfer + analyse (engine) + render${pad('page', 6)}${pad('panel', 7)}  vs ref`,
  );
  for (const scenario of report.scenarios) {
    const { totalMs, stages } = scenario.summary;
    const median = (stage: keyof typeof stages) => ms(stages[stage].median);
    const change = changes.get(scenario.id)?.change;
    console.log(
      `${scenario.id.padEnd(20)}${pad(scenario.elements.toLocaleString('en-US'), 9)}${pad(ms(totalMs.median), 8)}` +
        `${pad(ms(totalMs.p95), 7)}${pad(scenario.budget.totalMs === null ? '-' : ms(scenario.budget.totalMs), 8)}` +
        `  ${median('extract')} (${median('stabilise')}+${median('structure')}+${median('styles')}) + ${median('transfer')}` +
        ` + ${median('analyse')} (${median('engine')}) + ${median('render')}` +
        `${pad(ms(scenario.summary.pageLongestTaskMs), 6)}${pad(ms(scenario.summary.panelLongestTaskMs), 7)}` +
        `  ${change == null ? '-' : `${change > 0 ? '+' : ''}${Math.round(change * 100)}%`}` +
        (scenario.failures.length > 0 ? `  FAIL: ${scenario.failures.join('; ')}` : ''),
    );
  }
  console.log(
    `\nTimes in ms, median of ${report.runsPerScenario} runs; page and panel are the longest scan-attributable ` +
      `main-thread tasks over all runs (budget 50 ms).`,
  );
}

async function main(): Promise<number> {
  let options: Options;
  try {
    options = parseOptions(process.argv.slice(2));
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 2;
  }
  const results: ScenarioResult[] = [];
  let browser = 'unknown';
  for (const scenario of scenarios(options.only)) {
    const { result, browser: version } = await runScenario(scenario, options.runs);
    browser = version;
    results.push(result);
    console.log(`✓ ${scenario.id}: median ${ms(result.summary.totalMs.median)} ms`);
  }
  const report = benchReportSchema.parse({
    schema: 'component-atlas/bench',
    version: BENCH_REPORT_VERSION,
    recordedAt: new Date().toISOString(),
    revision: revision(),
    machine: machine(options.label, browser),
    runsPerScenario: options.runs,
    scenarios: results,
  } satisfies BenchReport);

  const reference = readReference();
  print(report, reference);
  fs.mkdirSync(BENCH_DIR, { recursive: true });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  fs.writeFileSync(LATEST, json);
  if (options.updateReference) fs.writeFileSync(REFERENCE, json);
  console.log(
    `\nWrote ${path.relative(REPO_ROOT, LATEST)}${options.updateReference ? ' and reference.json' : ''}.`,
  );
  return results.some((result) => result.failures.length > 0) ? 1 : 0;
}

process.exitCode = await main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  return 1;
});
