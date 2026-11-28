import type { Atom, PageAnalysis, Snapshot } from '@component-atlas/schema';
import { selectorHint } from './selector';

/** Instance ids listed per atom before the rest are counted. */
const MAX_LISTED_INSTANCES = 12;

export interface PageReportOptions {
  /** Atoms to show; the rest are counted. */
  readonly top: number;
  /** Goldens leave timings out: they are the only non-deterministic output. */
  readonly timings: boolean;
}

export function formatPageReport(
  slug: string,
  snapshot: Snapshot,
  analysis: PageAnalysis,
  { top, timings }: PageReportOptions,
): string {
  const { counts, rejected } = analysis;
  const lines = [
    `${slug}  ${snapshot.meta.url}`,
    `${counts.nodes} nodes → ${counts.logicalNodes} logical → ${counts.candidates} candidates → ` +
      `${counts.groups} groups → ${counts.atoms} atoms kept   (engine ${analysis.engineVersion})`,
    `rejected: ${Object.entries(rejected)
      .map(([reason, n]) => `${reason} ${n}`)
      .join(' · ')}`,
  ];
  if (timings) lines.push(`engine ${formatTimings(analysis.timings)}`);
  lines.push('');

  analysis.atoms.slice(0, top).forEach((atom, index) => {
    lines.push(...formatAtom(atom, index + 1, snapshot), '');
  });
  const hidden = analysis.atoms.length - top;
  if (hidden > 0) lines.push(`… ${hidden} more atoms (--top ${analysis.atoms.length} shows all)`);
  return lines.join('\n').trimEnd() + '\n';
}

function formatAtom(atom: Atom, rank: number, snapshot: Snapshot): string[] {
  const role = atom.role === null ? '' : ` [${atom.role}]`;
  const flags = atom.landmark ? '  landmark' : '';
  const sample = atom.instances[0] ?? 0;
  const listed = atom.instances.slice(0, MAX_LISTED_INSTANCES).join(' ');
  const more =
    atom.instances.length > MAX_LISTED_INSTANCES ? ` …+${atom.instances.length - MAX_LISTED_INSTANCES}` : '';
  const omitted = atom.instanceCount - atom.instances.length;
  return [
    `${String(rank).padStart(3)}. ×${atom.instanceCount}  ${atom.tag}${role}  ${atom.id}${flags}`,
    `     ${atom.descriptor}`,
    `     style   ${atom.styleSignature}`,
    ...(atom.classTokens.length > 0 ? [`     classes ${atom.classTokens.join(' ')}`] : []),
    ...(atom.scopeIds.length > 0 ? [`     scope   ${atom.scopeIds.join(' ')}`] : []),
    `     sample  #${sample}  ${selectorHint(snapshot.nodes, sample)}`,
    `     nodes   ${listed}${more}${omitted > 0 ? `  (+${omitted} omitted run tail)` : ''}`,
  ];
}

const ms = (value: number): string => `${value.toFixed(1)} ms`;

function formatTimings(t: PageAnalysis['timings']): string {
  return `${ms(t.total)} (tree ${ms(t.tree)} · candidates ${ms(t.candidates)} · fingerprints ${ms(t.fingerprints)} · atoms ${ms(t.atoms)})`;
}

export interface SummaryRow {
  readonly slug: string;
  readonly analysis: PageAnalysis;
  /** Median total engine time over the repeats, in ms. */
  readonly medianMs: number;
}

/** One line per page, then totals and the slowest page. */
export function formatCorpusSummary(rows: readonly SummaryRow[], repeat: number): string {
  const header = [
    'page',
    'nodes',
    'logical',
    'candidates',
    'groups',
    'atoms',
    `engine ms (median of ${repeat})`,
  ];
  const body = rows.map(({ slug, analysis: { counts }, medianMs }) => [
    slug,
    String(counts.nodes),
    String(counts.logicalNodes),
    String(counts.candidates),
    String(counts.groups),
    String(counts.atoms),
    medianMs.toFixed(1),
  ]);
  const widths = header.map((title, col) =>
    Math.max(title.length, ...body.map((row) => row[col]?.length ?? 0)),
  );
  const render = (cells: readonly string[]) =>
    cells
      .map((cell, col) => (col === 0 ? cell.padEnd(widths[col] ?? 0) : cell.padStart(widths[col] ?? 0)))
      .join('  ');

  const lines = [render(header), widths.map((w) => '─'.repeat(w)).join('  '), ...body.map(render)];
  const slowest = rows.reduce<SummaryRow | undefined>(
    (max, row) => (!max || row.medianMs > max.medianMs ? row : max),
    undefined,
  );
  if (slowest) {
    const total = rows.reduce((sum, row) => sum + row.medianMs, 0);
    lines.push(
      '',
      `${rows.length} pages, ${rows.reduce((sum, r) => sum + r.analysis.counts.atoms, 0)} atoms; ` +
        `engine ${total.toFixed(1)} ms in all; slowest ${slowest.slug} at ${slowest.medianMs.toFixed(1)} ms ` +
        `(${slowest.analysis.counts.nodes} nodes)`,
    );
  }
  return lines.join('\n') + '\n';
}
