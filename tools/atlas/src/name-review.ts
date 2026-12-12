import {
  DEFAULT_THRESHOLDS,
  analysedPrediction,
  matchClusters,
  resolveVerdict,
  truthClusters,
  unmatchedHigh,
  type VerdictResolution,
} from '@component-atlas/eval';
import type {
  ComponentCategory,
  NameEvidence,
  NameVerdict,
  PageLabels,
  Snapshot,
} from '@component-atlas/schema';
import { AtlasError } from './errors';

/** One High component no label matches, as the name verdict step shows it. */
export interface HighNameCandidate {
  /** The engine's stable component id: what a verdict is keyed to. */
  readonly id: string;
  readonly name: string;
  /** Why the engine chose the name: rule, strength and the evidence it read. */
  readonly evidence: NameEvidence;
  readonly category: ComponentCategory;
  readonly descriptor: string;
  readonly score: number;
  /** Node ids, ascending. */
  readonly instances: readonly number[];
  /** The stored verdict on this component id, if any, and how it applies now. */
  readonly verdict: NameVerdict | null;
  readonly resolution: VerdictResolution | null;
}

export interface NameReviewList {
  readonly engineVersion: string;
  /** In the engine's order: by instance count, then id. */
  readonly components: readonly HighNameCandidate[];
  /**
   * Verdicts on components this engine no longer reports as unmatched High
   * ones, other than those the reviewer added to the labels: kept on disk, but
   * they no longer count.
   */
  readonly orphaned: readonly NameVerdict[];
}

/**
 * The name verdict step for one page: the engine's High components that match
 * no label, judged exactly as `pnpm atlas eval` matches them. Engine output
 * reaches a reviewer only here, and only after the page's labels are
 * reviewed, so labelling stays independent of the engine.
 * @throws AtlasError `review_out_of_order` while the labels are a draft
 */
export function highNamesToReview(
  snapshot: Snapshot,
  labels: PageLabels,
  verdicts: readonly NameVerdict[],
): NameReviewList {
  if (labels.status !== 'reviewed') {
    throw new AtlasError(
      'review_out_of_order',
      "the engine's names are shown only after the page's labels are reviewed",
    );
  }
  const { prediction, analysis } = analysedPrediction(snapshot);
  const truth = truthClusters(labels, snapshot, prediction.nodeOf);
  const matching = matchClusters(truth, prediction.clusters, DEFAULT_THRESHOLDS.matchJaccard);
  const byId = new Map(analysis.components.map((component) => [component.id, component]));
  const verdictOf = new Map(verdicts.map((verdict) => [verdict.component.id, verdict]));

  const components = unmatchedHigh(prediction.clusters, matching).flatMap((cluster): HighNameCandidate[] => {
    const component = byId.get(cluster.id);
    if (!component) return [];
    const verdict = verdictOf.get(cluster.id) ?? null;
    return [
      {
        id: component.id,
        name: component.name,
        evidence: component.nameEvidence,
        category: component.category,
        descriptor: component.descriptor,
        score: component.confidence.score,
        instances: component.instances,
        verdict,
        resolution: verdict === null ? null : resolveVerdict(verdict, cluster),
      },
    ];
  });
  const listed = new Set(components.map((component) => component.id));
  const labelled = new Set(labels.components.map((component) => component.id));
  return {
    engineVersion: prediction.engineVersion,
    components,
    orphaned: verdicts.filter(
      (verdict) =>
        !listed.has(verdict.component.id) && !(verdict.addedAs !== null && labelled.has(verdict.addedAs)),
    ),
  };
}
