import type { ComponentCategory, PageLabels, Snapshot } from '@component-atlas/schema';
import { EvalError } from './errors';
import type { Cluster } from './metrics/clustering';

/** A labelled component, with its instances in the predictor's node ids. */
export interface TruthCluster extends Cluster {
  readonly name: string;
  readonly synonyms: readonly string[];
  readonly category: ComponentCategory;
}

/**
 * The labels as clusters the metrics can compare with a prediction.
 * @param nodeOf the predictor's node identity (see `Prediction.nodeOf`)
 * @throws EvalError `labels_mismatch` when the labels were made on another snapshot,
 *   `labels_conflict` when two components claim the same visible box
 */
export function truthClusters(
  labels: PageLabels,
  snapshot: Snapshot,
  nodeOf: (node: number) => number,
): TruthCluster[] {
  if (labels.snapshot.nodeCount !== snapshot.nodes.length) {
    throw new EvalError(
      'labels_mismatch',
      `labels were made on a snapshot of ${labels.snapshot.nodeCount} nodes; this one has ${snapshot.nodes.length}`,
    );
  }
  const owner = new Map<number, string>();
  return labels.components.map((component) => {
    const members = [...new Set(component.instances.map(nodeOf))].sort((a, b) => a - b);
    for (const member of members) {
      const other = owner.get(member);
      if (other !== undefined) {
        throw new EvalError(
          'labels_conflict',
          `${component.id} and ${other} both label node ${member} (a wrapper and its only child are one box)`,
        );
      }
      owner.set(member, component.id);
    }
    return {
      id: component.id,
      members,
      name: component.name,
      synonyms: component.synonyms,
      category: component.category,
    };
  });
}
