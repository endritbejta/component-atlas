import {
  analyzeSnapshot,
  buildLogicalTree,
  buildSnapshotTree,
  resolveSettings,
  type EngineSettings,
} from '@component-atlas/engine';
import type { PageAnalysis, Snapshot } from '@component-atlas/schema';
import type { Cluster } from './metrics/clustering';

/** A predicted component: one exact atom today, an approximate cluster or a named component later. */
export interface PredictedCluster extends Cluster {
  /** Shown in error lists: the structure descriptor, or the name once there is one. */
  readonly label: string;
  /** The engine's name, once it names components; feeds the accepted-name rate. */
  readonly name?: string;
}

export interface Prediction {
  readonly engineVersion: string;
  readonly clusters: readonly PredictedCluster[];
  /**
   * Maps any snapshot node to the node id the predictor reports it as. The
   * engine reports the innermost node of a wrapper chain, so a label on the
   * outer wrapper of the same visible box must count as the same node.
   */
  readonly nodeOf: (node: number) => number;
}

/**
 * What the harness evaluates. Approximate clustering, variants and naming
 * plug in as another predictor over the same snapshot; the metrics, the
 * baseline and the regression rule stay as they are.
 */
export type Predictor = (snapshot: Snapshot) => Prediction;

/** The current engine: kept exact atoms, each one predicted component. */
export function exactAtomPredictor(settings: Partial<EngineSettings> = {}): Predictor {
  const resolved = resolveSettings(settings);
  return (snapshot) => {
    const analysis = analyzeSnapshot(snapshot, { settings: resolved });
    // analyzeSnapshot keeps its logical tree private; rebuilding it (a few ms) keeps the engine's API unchanged.
    const { logicalOf } = buildLogicalTree(
      buildSnapshotTree(snapshot.nodes),
      resolved.wrapperRectTolerancePx,
    );
    return {
      engineVersion: analysis.engineVersion,
      clusters: atomClusters(analysis),
      nodeOf: (node) => logicalOf[node] ?? node,
    };
  };
}

export const atomClusters = (analysis: PageAnalysis): PredictedCluster[] =>
  analysis.atoms.map((atom) => ({ id: atom.id, members: atom.instances, label: atom.descriptor }));
