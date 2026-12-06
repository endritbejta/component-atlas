import type { Snapshot } from '@component-atlas/schema';
import type { AddComponentCommand, NodeSource } from './add-component-args';
import { loadFixture } from './fixtures';
import { addToLabels, type AdditionResult } from './label-add';
import { emptyLabels, readLabels, writeLabels } from './labels';
import { snapshotDom } from './snapshot-dom';

/**
 * Resolves the nodes, adds them through `addToLabels` (which refuses anything
 * `check-labels` would flag) and writes the file through `writeLabels` (which
 * validates the schema and the snapshot hash), so no label reaches disk
 * unchecked.
 * @throws AtlasError `label_rejected`, `labels_invalid`, `bad_args` (a selector that does not parse)
 */
export async function addComponent(
  command: AddComponentCommand,
): Promise<AdditionResult & { readonly snapshot: Snapshot }> {
  const { snapshot } = await loadFixture(command.dir);
  const stored = await readLabels(command.dir);
  const labels = stored?.labels ?? (await emptyLabels(command.dir, snapshot));
  const result = addToLabels(snapshot, labels, {
    target: command.target,
    nodes: resolve(snapshot, command.source),
    source: describeSource(command.source),
    notes: command.notes,
    unlabelledOnly: command.unlabelledOnly,
  });
  await writeLabels(command.dir, result.labels);
  return { ...result, snapshot };
}

const resolve = (snapshot: Snapshot, source: NodeSource): readonly number[] =>
  source.kind === 'nodes' ? source.nodes : snapshotDom(snapshot).select(source.selector);

const describeSource = (source: NodeSource): string =>
  source.kind === 'selector' ? source.selector : `nodes ${source.nodes.join(', ')}`;
