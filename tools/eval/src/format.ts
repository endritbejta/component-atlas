import type { BaselineComparison, PageComparison } from './baseline';
import { DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
import { GROUPS, summariseGroups, type CorpusEvaluation, type EvalPageResult, type Scores } from './corpus';
import { OVERRIDE_KINDS } from '@component-atlas/schema';
import { CORRECTION_RULE_SETS, REPORTED_RULES, correctionCount } from './corrections';
import { isNoise, type ClusterError } from './metrics/errors';
import { hasReviewedData, type LabelChanges } from './review';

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
      ['page', 'split', 'labels', 'P', 'R', 'F1', 'ARI', 'matched', 'names', 'fixes', 'ΔF1'],
      run.pages.map((page) => {
        const { bcubed, ari, matching, nameRate, counts } = page.evaluation;
        return [
          page.slug,
          page.split,
          labelsColumn(page),
          num(bcubed.precision),
          num(bcubed.recall),
          num(bcubed.f1),
          num(ari),
          `${matching.matches.length}/${counts.truthComponents}`,
          pct(nameRate),
          String(correctionCount(page.corrections)),
          formatDelta(deltaOf.get(page.slug)),
        ];
      }),
    ),
    '',
    `matched: true components paired with one predicted cluster at Jaccard ≥ ${thresholds.matchJaccard}. ` +
      'names: matched components named as labelled (name or synonym, case and separators ignored). ' +
      'fixes: estimated panel overrides to reach the labels (see the corrections table).',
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

  lines.push(...formatCorrections(summaries), '');
  lines.push(...formatHighConfidence(summaries), '');
  // Printed only once something is reviewed, so a draft-only run reads exactly as before the review workflow.
  if (hasReviewedData(run.pages)) {
    lines.push(...formatNameReview(run, summaries), '');
    lines.push(...formatReviewEffect(run, summaries), '');
  }
  lines.push(...formatComparison(comparison, thresholds));
  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Gate 1's measure, estimated offline (plan §11: a median of 5 or fewer per
 * page): the fewest overrides from the panel's own actions that turn each
 * page's inventory into its labels, under `REPORTED_RULES`. Missed
 * components are what no override can add; unjudged ones are optional
 * single instances no verdict speaks for. A second table puts every rule
 * set side by side, so a change of definition is never read as progress.
 */
function formatCorrections(summaries: ReturnType<typeof summariseGroups>): string[] {
  const present = GROUPS.flatMap((group) => {
    const summary = summaries[group.key];
    return summary ? [{ title: group.title, summary }] : [];
  });
  const rows = present.map(({ title, summary }) => {
    const { median, mean, byKind, missed, unjudged } = summary.corrections;
    return [
      title,
      String(summary.pages),
      String(median),
      mean.toFixed(1),
      ...OVERRIDE_KINDS.map((kind) => String(byKind[kind])),
      String(missed),
      String(unjudged),
    ];
  });
  const byRules = present.map(({ title, summary }) => [
    title,
    ...CORRECTION_RULE_SETS.map((name) => {
      const { median, mean } = summary.correctionsByRules[name];
      return `${median} / ${mean.toFixed(1)}`;
    }),
  ]);
  return [
    ...table(
      [
        `Corrections per page (${REPORTED_RULES})`,
        'pages',
        'median',
        'mean',
        ...OVERRIDE_KINDS,
        'missed',
        'unjudged',
      ],
      rows,
    ),
    '',
    'An offline estimate on the labels, not the Gate 1 measurement: the fewest panel overrides (split moves whole ' +
      'atoms or variants) that turn the inventory into the labels. Overrides pooled by kind; missed: labelled ' +
      'components the engine never lists, which no override adds; unjudged: unlabelled single instances no ' +
      'verdict judges, optional by the convention, not counted.',
    '',
    ...table(['Corrections by rule set (median / mean)', ...CORRECTION_RULE_SETS], byRules),
    '',
    'task-26: the first reading; convention: verdicts judge components and single instances are optional, every ' +
      'component listed; default-view: the convention on the panel\'s main list (README, "Corrections per page").',
  ];
}

/** A page's labels as the per-page table shows them: an AI pass is never printed as plain "reviewed". */
const labelsColumn = (page: EvalPageResult): string =>
  page.reviewerKind === 'ai' ? 'AI review' : page.status;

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

/**
 * Plan §10 as the reviewer measures it: a High component's name counts once
 * its page's labels are reviewed (matched High components by the labels'
 * names, unmatched ones by the name verdicts); the rest are unreviewed, not
 * failures. The rate over reviewed High components is §10's measure; over all
 * of them it is the floor until the review is done.
 */
function formatNameReview(run: CorpusEvaluation, summaries: ReturnType<typeof summariseGroups>): string[] {
  const rows = GROUPS.flatMap((group) => {
    const stats = summaries[group.key]?.nameReview;
    if (!stats) return [];
    const pages = run.pages.filter(group.includes);
    const reviewedPages = pages.filter((page) => page.status === 'reviewed').length;
    const reviewed = stats.accepted + stats.rejected;
    return [
      [
        group.title,
        `${reviewedPages}/${pages.length}`,
        String(stats.high),
        String(reviewed),
        String(stats.unreviewed),
        String(stats.stale),
        ratio(stats.accepted, reviewed),
        ratio(stats.accepted, stats.high),
      ],
    ];
  });
  if (rows.length === 0) return [];
  return [
    ...table(
      [
        'High names, reviewed',
        'pages',
        'High',
        'reviewed',
        'unreviewed',
        'stale',
        'accepted (reviewed)',
        'accepted (all)',
      ],
      rows,
    ),
    '',
    'pages: reviewed / all. reviewed: High components on reviewed pages judged by the labels (matched) or a name ' +
      'verdict (unmatched); the rest are unreviewed, not failures (stale: a verdict the engine has moved past). ' +
      'accepted (reviewed) is plan §10 (≥ 60%) over what is reviewed; accepted (all) counts unreviewed as not accepted.',
  ];
}

/** Each reviewed page on its draft and on its reviewed labels, then the groups' macro means. */
function formatReviewEffect(run: CorpusEvaluation, summaries: ReturnType<typeof summariseGroups>): string[] {
  const arrow = (before: number, after: number) => `${num(before)} → ${num(after)}`;
  const pageRows = run.pages.flatMap((page) => {
    if (page.reviewEffect === null) return [];
    const { draft, changes } = page.reviewEffect;
    const now = page.evaluation;
    return [
      [
        page.slug,
        formatChanges(changes),
        `+${changes.instancesAdded} −${changes.instancesRemoved}`,
        arrow(draft.bcubed.precision, now.bcubed.precision),
        arrow(draft.bcubed.recall, now.bcubed.recall),
        arrow(draft.bcubed.f1, now.bcubed.f1),
        `${pct(draft.nameRate)} → ${pct(now.nameRate)}`,
      ],
    ];
  });
  if (pageRows.length === 0)
    return ['Review effect: no page is reviewed with its draft on record (review.json).'];
  const groupRows = GROUPS.flatMap((group) => {
    const effect = summaries[group.key]?.reviewEffect;
    if (!effect) return [];
    return [
      [
        `macro, ${group.title} (${effect.pages})`,
        '',
        '',
        arrow(effect.draft.precision, effect.reviewed.precision),
        arrow(effect.draft.recall, effect.reviewed.recall),
        arrow(effect.draft.f1, effect.reviewed.f1),
        '',
      ],
    ];
  });
  return [
    ...table(
      ['Review effect, draft → reviewed', 'components', 'instances', 'P', 'R', 'F1', 'names'],
      [...pageRows, ...groupRows],
    ),
    '',
    'components: added, removed and renamed (name, synonyms or category) against the draft the review started from.',
  ];
}

const formatChanges = (changes: LabelChanges): string =>
  `+${changes.added} −${changes.removed} ~${changes.renamed}`;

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
