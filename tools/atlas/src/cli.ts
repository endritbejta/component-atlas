import path from 'node:path';
import { analyzeSnapshot, EngineError } from '@component-atlas/engine';
import { EvalError, formatEvalReport } from '@component-atlas/eval';
import { addComponent } from './add-component-run';
import { USAGE, parseCommand, type Command, type FixtureSelection } from './args';
import { classCensus, formatClassCensus } from './class-census';
import { AtlasError } from './errors';
import { checkLabelFiles, hasFailures } from './check-labels-run';
import { acceptBaseline, runEval } from './eval-run';
import { REPO_ROOT, listFixtureDirs, loadFixture, type Fixture } from './fixtures';
import { PUBLISHED_SCHEMA_FILE, checkPublishedSchema, writePublishedSchema } from './json-schema';
import { formatCorpusSummary, formatPageReport, type SummaryRow } from './format';
import { formatLabelChecks, formatSelection } from './label-format';
import { REVIEW_GUIDE_FILE, runReviewItems } from './review-items';
import { snapshotDom } from './snapshot-dom';

async function loadSelection(target: FixtureSelection): Promise<Fixture[]> {
  const dirs = target.kind === 'one' ? [target.dir] : await listFixtureDirs(target.pagesDir);
  if (dirs.length === 0) throw new AtlasError('fixture_unreadable', 'no fixtures found');
  return Promise.all(dirs.map(loadFixture));
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/** A regression exits 1, like any other failure, so a CI step can gate on it; bad arguments exit 2. */
async function runEvalCommand(command: Extract<Command, { kind: 'eval' }>): Promise<void> {
  const run = await runEval({ page: command.page, split: command.split, settings: command.settings });
  const overrides = Object.entries(command.settings).map(([name, value]) => `${name}=${String(value)}`);
  // A sweep's report must never pass for the default engine's.
  if (overrides.length > 0) process.stdout.write(`Settings overridden: ${overrides.join(', ')}\n\n`);
  process.stdout.write(formatEvalReport(run.evaluation, run.comparison));
  if (command.updateBaseline) {
    await acceptBaseline(run);
    process.stdout.write(`\nBaseline updated: ${run.evaluation.pages.map((p) => p.slug).join(', ')}.\n`);
  } else if (run.comparison?.failed) {
    process.exitCode = 1;
  }
}

/** Drift exits 1, so it can gate a check the way a regression does. */
async function runSchemaCommand({ write }: Extract<Command, { kind: 'schema' }>): Promise<void> {
  const file = path.relative(REPO_ROOT, PUBLISHED_SCHEMA_FILE);
  if (write) {
    await writePublishedSchema();
    process.stdout.write(`Wrote ${file}.\n`);
    return;
  }
  const { status } = await checkPublishedSchema();
  if (status === 'up_to_date') {
    process.stdout.write(`${file} matches the export's Zod schema.\n`);
    return;
  }
  process.stdout.write(
    `${file} is ${status === 'missing' ? 'missing' : 'out of date'}: run \`pnpm atlas schema --write\`.\n`,
  );
  process.exitCode = 1;
}

async function runReviewItemsCommand({ write }: Extract<Command, { kind: 'review-items' }>): Promise<void> {
  const report = await runReviewItems({ write });
  const guide = path.relative(REPO_ROOT, REVIEW_GUIDE_FILE);
  for (const { item, problem } of report.problems) process.stdout.write(`${item}: ${problem}\n`);
  const lines = {
    up_to_date: `${guide} lists all ${report.items} review items.`,
    written: `Wrote the ${report.items} review items into ${guide}.`,
    drifted: `${guide} is out of date: run \`pnpm atlas review-items --write\`.`,
  };
  process.stdout.write(`${lines[report.guide]}\n`);
  if (report.problems.length > 0 || report.guide === 'drifted') process.exitCode = 1;
}

async function runSelectCommand({ dir, selector }: Extract<Command, { kind: 'select' }>): Promise<void> {
  const { snapshot } = await loadFixture(dir);
  process.stdout.write(formatSelection(snapshot, selector, snapshotDom(snapshot).select(selector)));
}

/** A problem exits 1, so the check can gate like the eval does. */
async function runCheckLabelsCommand({
  page,
  against,
}: Extract<Command, { kind: 'check-labels' }>): Promise<void> {
  const checks = await checkLabelFiles({ page, against });
  process.stdout.write(formatLabelChecks(checks));
  if (hasFailures(checks)) process.exitCode = 1;
}

/** Prints what was added the way `select` prints a match, to check against the screenshot. */
async function runAddComponentCommand(command: Extract<Command, { kind: 'add-component' }>): Promise<void> {
  const { added, snapshot } = await addComponent(command);
  const verb = command.target.kind === 'new' ? 'Added' : 'Extended';
  process.stdout.write(`${verb} ${command.target.id} in ${path.basename(command.dir)}: `);
  process.stdout.write(formatSelection(snapshot, 'the new instances', added));
}

async function run(command: Command): Promise<void> {
  if (command.kind === 'eval') return runEvalCommand(command);
  if (command.kind === 'schema') return runSchemaCommand(command);
  if (command.kind === 'review-items') return runReviewItemsCommand(command);
  if (command.kind === 'select') return runSelectCommand(command);
  if (command.kind === 'check-labels') return runCheckLabelsCommand(command);
  if (command.kind === 'add-component') return runAddComponentCommand(command);
  const fixtures = await loadSelection(command.target);
  switch (command.kind) {
    case 'report': {
      for (const { slug, snapshot } of fixtures) {
        const analysis = analyzeSnapshot(snapshot);
        process.stdout.write(formatPageReport(slug, snapshot, analysis, { top: command.top, timings: true }));
      }
      return;
    }
    case 'summary': {
      // Warm the JIT on every page first, so the first page in the table is not charged for compilation.
      for (const { snapshot } of fixtures) analyzeSnapshot(snapshot);
      const rows: SummaryRow[] = fixtures.map(({ slug, snapshot }) => {
        const runs = Array.from({ length: command.repeat }, () => analyzeSnapshot(snapshot));
        const analysis = runs[0] ?? analyzeSnapshot(snapshot);
        return { slug, analysis, medianMs: median(runs.map((r) => r.timings.total)) };
      });
      process.stdout.write(formatCorpusSummary(rows, command.repeat));
      return;
    }
    case 'classes': {
      process.stdout.write(formatClassCensus(classCensus(fixtures.map((f) => f.snapshot)), command.top));
      return;
    }
  }
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
  return `${error.message}${cause}`;
}

async function main(): Promise<void> {
  let command: Command;
  try {
    command = parseCommand(process.argv.slice(2), process.cwd());
  } catch (error) {
    console.error(`${describe(error)}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  try {
    await run(command);
  } catch (error) {
    // Expected failures get one line; anything else is a bug and keeps its stack.
    console.error(
      error instanceof AtlasError || error instanceof EngineError || error instanceof EvalError
        ? describe(error)
        : error,
    );
    process.exitCode = 1;
  }
}

await main();
