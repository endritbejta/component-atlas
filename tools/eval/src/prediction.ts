import {
  analyzeSnapshot,
  buildLogicalTree,
  buildSnapshotTree,
  resolveSettings,
  type EngineSettings,
} from '@component-atlas/engine';
import { NO_MARKS, listSection, type ListSection } from '@component-atlas/inventory';
import type { ConfidenceBand, PageAnalysis, Snapshot } from '@component-atlas/schema';
import type { Cluster } from './metrics/clustering';

/** A predicted component: a top-level cluster of atoms today, a named component later. */
export interface PredictedCluster extends Cluster {
  /** Shown in error lists: the name and the structure descriptor. */
  readonly label: string;
  /** The engine's name; feeds the accepted-name rate. A predictor that names nothing leaves it out. */
  readonly name?: string;
  /** The engine's confidence band; feeds the High-confidence stats (plan §10). Left out when not scored. */
  readonly confidence?: ConfidenceBand;
  /**
   * How the panel can take it apart: its member atoms and their looks. Feeds
   * the corrections estimate, whose splits move whole atoms or variants. A
   * predictor without atoms leaves it out; the cluster is then one atom.
   */
  readonly structure?: ClusterStructure;
  /**
   * Where the panel lists it before any edit (`listSection`, the panel's own
   * definition): the corrections estimate counts hides in the main list
   * only. A predictor the panel never shows leaves it out: the main list.
   */
  readonly section?: ListSection;
}

/** A predicted cluster's member atoms (the medoid first) and its variants. */
export interface ClusterStructure {
  readonly atoms: readonly Cluster[];
  /** Each variant's member atom ids; every atom is in exactly one. */
  readonly variants: readonly (readonly string[])[];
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
 * What the harness evaluates. Variants and naming plug in as another
 * predictor over the same snapshot; the metrics, the baseline and the
 * regression rule stay as they are.
 */
export type Predictor = (snapshot: Snapshot) => Prediction;

/**
 * The current engine: each top-level component is one predicted cluster.
 * Parts are left out, as the labels leave them out ("parts are not
 * components", docs/labelling.md): their nodes count only if a label names them.
 */
export function componentPredictor(settings: Partial<EngineSettings> = {}): Predictor {
  const resolved = resolveSettings(settings);
  return (snapshot) => analysedPrediction(snapshot, resolved).prediction;
}

/**
 * The component predictor's prediction with the analysis it came from, for
 * callers that need more of a component than the metrics do (its name's
 * evidence, say) and must see exactly the clusters the eval scores.
 */
export function analysedPrediction(
  snapshot: Snapshot,
  settings: EngineSettings = resolveSettings(),
): { readonly prediction: Prediction; readonly analysis: PageAnalysis } {
  const analysis = analyzeSnapshot(snapshot, { settings });
  // analyzeSnapshot keeps its logical tree private; rebuilding it (a few ms) keeps the engine's API unchanged.
  const { logicalOf } = buildLogicalTree(buildSnapshotTree(snapshot.nodes), settings.wrapperRectTolerancePx);
  return {
    analysis,
    prediction: {
      engineVersion: analysis.engineVersion,
      clusters: componentClusters(analysis),
      nodeOf: (node) => logicalOf[node] ?? node,
    },
  };
}

export function componentClusters(analysis: PageAnalysis): PredictedCluster[] {
  const instancesOf = new Map(analysis.atoms.map((atom) => [atom.id, atom.instances]));
  return analysis.components.map((component) => ({
    id: component.id,
    members: component.instances,
    label: `${component.name} ${component.descriptor}`,
    name: component.name,
    confidence: component.confidence.band,
    section: listSection(component, NO_MARKS),
    structure: {
      atoms: component.atoms.map((id) => ({ id, members: instancesOf.get(id) ?? [] })),
      variants: component.variants.map((variant) => variant.atoms),
    },
  }));
}
