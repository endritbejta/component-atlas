import type { Atom, Component, PageAnalysis, Part, Snapshot } from '@component-atlas/schema';
import { selectorHint } from './selector';

/** Instance ids listed per component before the rest are counted. */
const MAX_LISTED_INSTANCES = 12;

export interface PageReportOptions {
  /** Components to show; the rest are counted. */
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
      `${counts.groups} atoms → ${counts.clusters} clusters → ${counts.components} components ` +
      `(+${counts.parts} parts, ${counts.atoms} atoms)   (engine ${analysis.engineVersion})`,
    `rejected: ${Object.entries(rejected)
      .map(([reason, n]) => `${reason} ${n}`)
      .join(' · ')}`,
  ];
  if (timings) lines.push(`engine ${formatTimings(analysis.timings)}`);
  lines.push('');

  const atoms = new Map(analysis.atoms.map((atom) => [atom.id, atom]));
  analysis.components.slice(0, top).forEach((component, index) => {
    lines.push(...formatComponent(component, index + 1, atoms, snapshot), '');
  });
  const hidden = analysis.components.length - top;
  if (hidden > 0) lines.push(`… ${hidden} more components (--top ${analysis.components.length} shows all)`);
  return lines.join('\n').trimEnd() + '\n';
}

function formatComponent(
  component: Component,
  rank: number,
  atoms: ReadonlyMap<string, Atom>,
  snapshot: Snapshot,
): string[] {
  const role = component.role === null ? '' : ` [${component.role}]`;
  const flags = component.landmark ? '  landmark' : '';
  const sample = component.instances[0] ?? 0;
  const { confidence } = component;
  // Inputs added by later engine versions are absent from older analyses.
  const inputs = Object.entries(confidence.inputs)
    .flatMap(([name, value]) => (value === undefined ? [] : [`${name} ${value.toFixed(2)}`]))
    .join(' · ');
  const evidence = component.nameEvidence;
  const qualifier = evidence.qualifier === null ? '' : `; ${evidence.qualifier}`;
  return [
    `${String(rank).padStart(3)}. ${component.name}  ×${component.instanceCount}  ${component.category}  ${component.tag}${role}  ${component.id}${flags}`,
    `     name    ${evidence.rule} (${evidence.strength}): ${evidence.signal}${qualifier}`,
    `     ${component.descriptor}`,
    `     style   ${component.styleSignature}`,
    ...(component.classTokens.length > 0 ? [`     classes ${component.classTokens.join(' ')}`] : []),
    ...(component.scopeIds.length > 0 ? [`     scope   ${component.scopeIds.join(' ')}`] : []),
    `     conf    ${confidence.score.toFixed(2)} ${confidence.band} (${inputs})`,
    `     sample  #${sample}  ${selectorHint(snapshot.nodes, sample)}`,
    `     nodes   ${listNodes(component.instances, component.instanceCount)}`,
    ...(component.atoms.length > 1
      ? component.atoms.map((id) => {
          const atom = atoms.get(id);
          return `     atom    ×${atom?.instanceCount ?? 0} ${id}  ${atom?.descriptor ?? ''} | ${atom?.styleSignature ?? ''}`;
        })
      : []),
    ...(component.variants.length > 1
      ? component.variants.map(
          (v) => `     variant ×${v.instanceCount} ${v.label}  (${v.atoms.length} atoms)`,
        )
      : []),
    ...component.parts.map(formatPart),
  ];
}

function formatPart(part: Part): string {
  const outside = part.outside > 0 ? `, ${part.outside} outside` : '';
  return `     part    ×${part.instanceCount} ${part.name} ${part.id}  ${part.descriptor}  (in ${Math.round(part.coverage * 100)}%${outside})`;
}

function listNodes(instances: readonly number[], instanceCount: number): string {
  const listed = instances.slice(0, MAX_LISTED_INSTANCES).join(' ');
  const more = instances.length > MAX_LISTED_INSTANCES ? ` …+${instances.length - MAX_LISTED_INSTANCES}` : '';
  const omitted = instanceCount - instances.length;
  return `${listed}${more}${omitted > 0 ? `  (+${omitted} omitted run tail)` : ''}`;
}

const ms = (value: number): string => `${value.toFixed(1)} ms`;

function formatTimings(t: PageAnalysis['timings']): string {
  return (
    `${ms(t.total)} (tree ${ms(t.tree)} · candidates ${ms(t.candidates)} · fingerprints ${ms(t.fingerprints)} · ` +
    `atoms ${ms(t.atoms)} · clustering ${ms(t.clustering)} · refine ${ms(t.refine)})`
  );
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
    'atoms',
    'components',
    'parts',
    `engine ms (median of ${repeat})`,
  ];
  const body = rows.map(({ slug, analysis: { counts }, medianMs }) => [
    slug,
    String(counts.nodes),
    String(counts.logicalNodes),
    String(counts.candidates),
    String(counts.groups),
    String(counts.components),
    String(counts.parts),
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
      `${rows.length} pages, ${rows.reduce((sum, r) => sum + r.analysis.counts.components, 0)} components; ` +
        `engine ${total.toFixed(1)} ms in all; slowest ${slowest.slug} at ${slowest.medianMs.toFixed(1)} ms ` +
        `(${slowest.analysis.counts.nodes} nodes)`,
    );
  }
  return lines.join('\n') + '\n';
}
