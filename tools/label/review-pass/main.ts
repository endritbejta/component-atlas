import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ReviewApiError, httpReviewApi } from './api';
import {
  ReviewPlanError,
  applyLabelPlan,
  applyVerdictPlan,
  type LabelPassResult,
  type NamePassResult,
} from './apply';
import { reviewPlanSchema, type ReviewPlan } from './plan';

const USAGE = `Usage: pnpm label:apply <labels|names> <plan.json>... [--server http://127.0.0.1:5178/]
Applies review plans (fixtures/review-plans/<slug>.json) through a running \`pnpm label\` server:
  labels  edits, item decisions, every component confirmed, the page marked reviewed
  names   a verdict on every unmatched High component (only on reviewed pages)`;

const DEFAULT_SERVER = 'http://127.0.0.1:5178/';
const STEPS = ['labels', 'names'] as const;
type Step = (typeof STEPS)[number];

class UsageError extends Error {
  override readonly name = 'UsageError';
}

interface Args {
  readonly step: Step;
  readonly plans: readonly string[];
  readonly server: string;
}

function parse(argv: readonly string[]): Args {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: { server: { type: 'string' } },
    allowPositionals: true,
  });
  const [step, ...plans] = positionals;
  if (!STEPS.some((known) => known === step)) throw new UsageError(`unknown step ${step ?? '(none)'}`);
  if (plans.length === 0) throw new UsageError('name at least one plan file');
  return { step: step as Step, plans, server: values.server ?? DEFAULT_SERVER };
}

/** @throws ReviewPlanError when the file is unreadable or not a valid plan */
async function readPlan(file: string): Promise<ReviewPlan> {
  let json: unknown;
  try {
    json = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    throw new ReviewPlanError(
      `cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const parsed = reviewPlanSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new ReviewPlanError(`${file}: ${issues.join('; ')}`);
  }
  if (parsed.data.page !== path.basename(file, '.json')) {
    throw new ReviewPlanError(`${file} is a plan for ${parsed.data.page}; name it after its page`);
  }
  return parsed.data;
}

function reportLabels(result: LabelPassResult): string {
  const lines = [
    `${result.slug}: reviewed, ${result.components} components confirmed, items ${result.items.kept} kept / ${result.items.changed} changed; wrote ${result.written.join(', ') || 'nothing'}`,
    ...result.changes.map(({ change, reason }) => `  - ${change}: ${reason}`),
  ];
  return lines.join('\n');
}

const reportNames = (result: NamePassResult): string =>
  `${result.slug}: engine ${result.engineVersion} verdicts ${result.counts.accepted} accepted, ` +
  `${result.counts.renamed} renamed, ${result.counts['not-component']} not components` +
  (result.added.length > 0 ? `; added ${result.added.join(', ')}` : '') +
  `; wrote ${result.written.join(', ') || 'nothing'}`;

/** Pages are applied one by one; the first failure stops the run, leaving later pages untouched. */
async function main(): Promise<void> {
  let args: Args;
  try {
    args = parse(process.argv.slice(2));
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  const api = httpReviewApi(args.server);
  try {
    for (const file of args.plans) {
      const plan = await readPlan(file);
      console.log(
        args.step === 'labels'
          ? reportLabels(await applyLabelPlan(api, plan))
          : reportNames(await applyVerdictPlan(api, plan)),
      );
    }
  } catch (error) {
    if (!(error instanceof ReviewPlanError || error instanceof ReviewApiError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}

await main();
