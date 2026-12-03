import type { BaselineComparison, PageComparison } from './baseline';
import { DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
import { GROUPS, summariseGroups, type CorpusEvaluation, type EvalPageResult, type Scores } from './corpus';
import { isNoise, type ClusterError } from './metrics/errors';

const num = (value: number): string => value.toFixed(3);
const signed = (value: number): string => (value >= 0 ? '+' : '') + value.toFixed(3);
const pct = (value: number | null): string => (value === null ? 'n/a' : `${Math.round(value * 100)}%`);

/** Fixed-width columns; the first is left-aligned, the rest right-aligned. */
function table(header: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = header.map((title, col) =>
    Math.max(title.length, ...rows.map((row) => row[col]?.length ?? 0)),
  );
  const render = (cells: readonly string[]) =>
    cells
      .map((cell, col) => (col === 0 ? cell.padEnd(widths[col] ?? 0) : cell.padStart(widths[col] ?? 0)))
      .join('  ')
      .trimEnd();
  return [render(header), widths.map((w) => '─'.repeat(w)).join('  '), ...rows.map(render)];
}

/**
 * The `pnpm atlas eval` report: a per-page table, each page's worst splits
 * and merges, averages per group, and the baseline diff when there is one.
 */
export function formatEvalReport(
  run: CorpusEvaluation,
  comparison: BaselineComparison | null,
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS,
): string {
  const summaries = summariseGroups(run.pages);
  const deltaOf = new Map(comparison?.pages.map((page) => [page.slug, page]));
  const lines: string[] = [
    `Detection eval · engine ${run.engineVersion} · ${run.pages.length} labelled pages · B-cubed over instances`,
    '',
    ...table(
      ['page', 'split', 'labels', 'P', 'R', 'F1', 'ARI', 'matched', 'names', 'ΔF1'],
      run.pages.map((page) => {
        const { bcubed, ari, matching, nameRate, counts } = page.evaluation;
        return [
          page.slug,
          page.split,
          page.status,
          num(bcubed.precision),
          num(bcubed.recall),
          num(bcubed.f1),
          num(ari),
          `${matching.matches.length}/${counts.truthComponents}`,
          pct(nameRate),
          formatDelta(deltaOf.get(page.slug)),
        ];
      }),
    ),
    '',
    `matched: true components paired with one predicted cluster at Jaccard ≥ ${thresholds.matchJaccard}. ` +
      'names: matched components named as labelled (name or synonym, case and separators ignored).',
    '',
  ];

  for (const page of run.pages) lines.push(...formatPageErrors(page, thresholds.topErrors), '');

  lines.push(
    ...table(
      [
        'group',
        'pages',
        'micro P',
        'micro R',
        'micro F1',
        'micro ARI',
        'macro P',
        'macro R',
        'macro F1',
        'macro ARI',
        'names µ',
        'names M',
      ],
      GROUPS.map((group) => {
        const summary = summaries[group.key];
        return [
          group.title,
          String(summary?.pages ?? 0),
          ...scoreCells(summary?.micro),
          ...scoreCells(summary?.macro),
          summary ? pct(summary.names.micro) : '–',
          summary ? pct(summary.names.macro) : '–',
        ];
      }),
    ),
    '',
  );

  lines.push(...formatHighConfidence(summaries), '');
  lines.push(...formatComparison(comparison, thresholds));
  return lines.join('\n').trimEnd() + '\n';
}

const ratio = (part: number, whole: number): string => (whole === 0 ? 'n/a' : pct(part / whole));

/**
 * The High band against the labels: how often a High component is a labelled
 * one (plan §6.8 wants 90%), and how many High names a reviewer accepts
 * (§10 wants 60%), strictly over every High component and over the matched ones.
 */
function formatHighConfidence(summaries: ReturnType<typeof summariseGroups>): string[] {
  const rows = GROUPS.flatMap((group) => {
    const stats = summaries[group.key]?.highConfidence;
    if (!stats) return [];
    return [
      [
        group.title,
        String(stats.predicted),
        ratio(stats.matched, stats.predicted),
        ratio(stats.accepted, stats.predicted),
        ratio(stats.accepted, stats.matched),
      ],
    ];
  });
  if (rows.length === 0) return [];
  return [
    ...table(['High confidence', 'components', 'matched', 'names (all)', 'names (matched)'], rows),
    '',
    'matched: High components paired with a labelled one (plan §6.8: ≥ 90%). names: High components named as ' +
      'labelled, over all of them (plan §10: ≥ 60%) and over the matched ones.',
  ];
}

const scoreCells = (scores: Scores | undefined): string[] =>
  scores ? [scores.precision, scores.recall, scores.f1, scores.ari].map(num) : ['–', '–', '–', '–'];

function formatDelta(page: PageComparison | undefined): string {
  if (!page) return '';
  switch (page.kind) {
    case 'compared':
      return signed(page.delta) + (page.regressed ? ' ✗' : '');
    case 'new':
      return 'new';
    case 'labels-changed':
      return 'relabelled';
  }
}

function formatPageErrors(page: EvalPageResult, top: number): string[] {
  const truthName = new Map(page.truth.map((t) => [t.id, t.name]));
  const predictedLabel = new Map(page.predicted.map((p) => [p.id, p.label]));
  const { splits, merges } = page.evaluation;
  const lines = [page.slug];
  const section = (title: string, errors: readonly ClusterError[], describe: (e: ClusterError) => string) => {
    if (errors.length === 0) {
      lines.push(`  ${title}: none`);
      return;
    }
    lines.push(`  ${title} (${errors.length}, worst ${Math.min(top, errors.length)}):`);
    for (const error of errors.slice(0, top)) lines.push(`    ${describe(error)}`);
  };

  section('splits', splits, (error) => {
    const parts = error.fragments.map((f) =>
      f.cluster === null ? `${f.count} not predicted` : `${f.count}`,
    );
    return `${truthName.get(error.cluster) ?? error.cluster} ×${error.size}: ${error.misplaced} misplaced, in ${parts.join(' + ')}`;
  });
  const predicted = (id: string) => `component ${id.slice(0, 8)}`;
  section(
    'merges',
    merges.filter((error) => !isNoise(error)),
    (error) => {
      const parts = error.fragments.map((f) =>
        f.cluster === null ? `${f.count} unlabelled` : `${f.count} ${truthName.get(f.cluster) ?? f.cluster}`,
      );
      const label = predictedLabel.get(error.cluster) ?? error.cluster;
      return `${predicted(error.cluster)} ×${error.size} ${truncate(label, 60)}: ${parts.join(' + ')}`;
    },
  );
  section('noise', merges.filter(isNoise), (error) => {
    const label = predictedLabel.get(error.cluster) ?? error.cluster;
    return `${predicted(error.cluster)} ×${error.size} ${truncate(label, 80)}`;
  });
  return lines;
}

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

function formatComparison(comparison: BaselineComparison | null, thresholds: EvalThresholds): string[] {
  if (!comparison) return ['No baseline yet: run with --update-baseline to record one.'];
  const lines: string[] = [];
  const { overall } = comparison;
  if (overall) {
    lines.push(
      `Baseline: macro F1 ${num(overall.f1)} vs ${num(overall.baselineF1)} (${signed(overall.delta)}) over ` +
        `${comparison.pages.filter((p) => p.kind === 'compared').length} pages; ` +
        `fails below −${thresholds.maxOverallF1Drop} overall or −${thresholds.maxPageF1Drop} on any page.`,
    );
  }
  const regressed = comparison.pages.filter((p) => p.kind === 'compared' && p.regressed);
  if (overall?.regressed) lines.push(`✗ overall F1 dropped by ${num(-overall.delta)}`);
  for (const page of regressed) {
    if (page.kind === 'compared') lines.push(`✗ ${page.slug}: F1 ${num(page.baselineF1)} → ${num(page.f1)}`);
  }
  const fresh = comparison.pages.filter((p) => p.kind === 'new').map((p) => p.slug);
  const relabelled = comparison.pages.filter((p) => p.kind === 'labels-changed').map((p) => p.slug);
  if (fresh.length > 0) lines.push(`Not in the baseline yet: ${fresh.join(', ')}.`);
  if (relabelled.length > 0) {
    lines.push(`Labels changed since the baseline, not compared: ${relabelled.join(', ')}.`);
  }
  if (fresh.length + relabelled.length > 0)
    lines.push('Run with --update-baseline to accept their current scores.');
  lines.push(comparison.failed ? 'REGRESSION: the regression rule failed.' : 'OK: no regression.');
  return lines;
}
