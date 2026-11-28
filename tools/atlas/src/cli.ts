import { analyzeSnapshot, EngineError } from '@component-atlas/engine';
import { USAGE, parseCommand, type Command, type FixtureSelection } from './args';
import { classCensus, formatClassCensus } from './class-census';
import { AtlasError } from './errors';
import { listFixtureDirs, loadFixture, type Fixture } from './fixtures';
import { formatCorpusSummary, formatPageReport, type SummaryRow } from './format';

async function loadSelection(target: FixtureSelection): Promise<Fixture[]> {
  const dirs = target.kind === 'one' ? [target.dir] : await listFixtureDirs(target.pagesDir);
  if (dirs.length === 0) throw new AtlasError('fixture_unreadable', 'no fixtures found');
  return Promise.all(dirs.map(loadFixture));
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

async function run(command: Command): Promise<void> {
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
    console.error(error instanceof AtlasError || error instanceof EngineError ? describe(error) : error);
    process.exitCode = 1;
  }
}

await main();
