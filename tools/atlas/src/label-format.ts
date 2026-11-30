import type { Snapshot } from '@component-atlas/schema';
import type { PageLabelCheck } from './check-labels-run';
import { selectorHint } from './selector';

/**
 * One line per match: id, where it is and what it says, so a labeller can
 * tell the instances apart against the screenshot. The ids line comes first,
 * ready to paste into `instances`.
 */
export function formatSelection(snapshot: Snapshot, selector: string, ids: readonly number[]): string {
  const lines = [`${ids.length} node${ids.length === 1 ? '' : 's'} match ${selector}`, `[${ids.join(', ')}]`];
  for (const id of ids) {
    const node = snapshot.nodes[id];
    if (!node) continue;
    const [x, y, w, h] = node.rect;
    const flags = [node.hidden ? `hidden ${node.hidden}` : '', w === 0 || h === 0 ? 'empty box' : '']
      .filter(Boolean)
      .join(', ');
    const text = node.text.sample ? `  "${node.text.sample}"` : '';
    lines.push(
      `${String(id).padStart(6)}  ${`${x},${y} ${w}×${h}`.padEnd(22)}${selectorHint(snapshot.nodes, id)}${text}` +
        (flags ? `  (${flags})` : ''),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function formatLabelChecks(checks: readonly PageLabelCheck[]): string {
  const lines: string[] = [];
  for (const check of checks) {
    const corpus = check.inEvalCorpus ? 'eval corpus' : 'not in eval corpus';
    if (check.invalid !== null) {
      lines.push(`✗ ${check.slug} (${corpus}): ${check.invalid}`);
      continue;
    }
    const mark = check.problems.length === 0 ? '✓' : '✗';
    lines.push(
      `${mark} ${check.slug} (${corpus}): ${check.components} components, ${check.instances} instances`,
    );
    for (const problem of check.problems) lines.push(`    ${problem.component}: ${problem.message}`);
  }
  const failing = checks.filter((check) => check.invalid !== null || check.problems.length > 0).length;
  lines.push(
    '',
    failing === 0
      ? `All ${checks.length} labels files pass.`
      : `${failing} of ${checks.length} labels files fail.`,
  );
  return `${lines.join('\n')}\n`;
}
