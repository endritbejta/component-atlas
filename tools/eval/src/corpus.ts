import {
  reviewerKindOf,
  type EvalSplit,
  type LabelStatus,
  OVERRIDE_KINDS,
  type NameVerdict,
  type OverrideKind,
  type PageLabels,
  type ReviewerKind,
  type Snapshot,
} from '@component-atlas/schema';
import { DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
import {
  CORRECTION_RULE_SETS,
  REPORTED_RULES,
  correctionCount,
  estimateUnderEveryRuleSet,
  type CorrectionEstimate,
  type CorrectionRuleSet,
} from './corrections';
import { adjustedRandIndex } from './metrics/ari';
import { bcubed } from './metrics/bcubed';
import { concatAlignments } from './metrics/clustering';
import { poolHighConfidence, type HighConfidenceStats } from './metrics/confidence';
import { evaluatePage, type PageEvaluation } from './page';
import type { PredictedCluster, Predictor } from './prediction';
import {
  labelChanges,
  nameReviewStats,
  poolNameReview,
  type LabelChanges,
  type NameReviewStats,
} from './review';
import { truthClusters, type TruthCluster } from './truth';

/** One labelled page, loaded: what the file system layer hands the harness. */
export interface EvalPageInput {
  readonly slug: string;
  readonly category: string;
  readonly split: EvalSplit;
  readonly snapshot: Snapshot;
  readonly labels: PageLabels;
  /** sha256 of the labels file: the baseline is comparable only while the labels are unchanged. */
  readonly labelsSha256: string;
  /** The draft the page's review started from (its review.json); absent when it has none. */
  readonly draftLabels?: PageLabels | undefined;
  /** The reviewer's name verdicts (its name-verdicts.json); absent or empty when there are none. */
  readonly verdicts?: readonly NameVerdict[] | undefined;
}

/** A reviewed page scored on the draft its review started from, to report what the review changed. */
export interface PageReviewEffect {
  readonly draft: PageEvaluation;
  readonly changes: LabelChanges;
}

export interface EvalPageResult {
  readonly slug: string;
  readonly category: string;
  readonly split: EvalSplit;
  readonly status: LabelStatus;
  /** Who reviewed the labels; null for a draft. An AI pass is reported apart from a person's review. */
  readonly reviewerKind: ReviewerKind | null;
  readonly labelsSha256: string;
  readonly truth: readonly TruthCluster[];
  readonly predicted: readonly PredictedCluster[];
  readonly evaluation: PageEvaluation;
  readonly verdicts: readonly NameVerdict[];
  /** High names as reviewed (plan §10); null when the predictor scores no confidence. */
  readonly nameReview: NameReviewStats | null;
  /** Only for a reviewed page with the draft its review started from. */
  readonly reviewEffect: PageReviewEffect | null;
  /** The fewest panel overrides that turn the engine's inventory into the labels (Gate 1's offline estimate), under `REPORTED_RULES`. */
  readonly corrections: CorrectionEstimate;
  /** The same estimate under every rule set, for the side-by-side table. */
  readonly correctionsByRules: Readonly<Record<CorrectionRuleSet, CorrectionEstimate>>;
}

export interface CorpusEvaluation {
  readonly engineVersion: string;
  /** In input order. */
  readonly pages: readonly EvalPageResult[];
}

export function evaluateCorpus(
  pages: readonly EvalPageInput[],
  predictor: Predictor,
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS,
): CorpusEvaluation {
  let engineVersion = '';
  const results = pages.map((page): EvalPageResult => {
    const prediction = predictor(page.snapshot);
    engineVersion = prediction.engineVersion;
    const truth = truthClusters(page.labels, page.snapshot, prediction.nodeOf);
    const evaluation = evaluatePage(truth, prediction.clusters, thresholds);
    const reviewed = page.labels.status === 'reviewed';
    const verdicts = page.verdicts ?? [];
    const correctionsByRules = estimateUnderEveryRuleSet({ truth, predicted: prediction.clusters, verdicts });
    const draft = reviewed ? page.draftLabels : undefined;
    return {
      slug: page.slug,
      category: page.category,
      split: page.split,
      status: page.labels.status,
      reviewerKind: reviewerKindOf(page.labels),
      labelsSha256: page.labelsSha256,
      truth,
      predicted: prediction.clusters,
      evaluation,
      verdicts,
      nameReview: nameReviewStats({
        reviewed,
        predicted: prediction.clusters,
        matching: evaluation.matching,
        accepted: new Map(truth.map((t) => [t.id, t])),
        verdicts,
      }),
      corrections: correctionsByRules[REPORTED_RULES],
      correctionsByRules,
      reviewEffect:
        draft === undefined
          ? null
          : {
              draft: evaluatePage(
                truthClusters(draft, page.snapshot, prediction.nodeOf),
                prediction.clusters,
                thresholds,
              ),
              changes: labelChanges(draft, page.labels),
            },
    };
  });
  return { engineVersion, pages: results };
}

export interface Scores {
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
  readonly ari: number;
}

export interface GroupSummary {
  readonly pages: number;
  /** All pages' items pooled: big pages weigh more. */
  readonly micro: Scores;
  /** The mean of per-page scores: every page weighs the same. The regression rule's "overall F1". */
  readonly macro: Scores;
  /**
   * Accepted-name rate: micro over every matched component of the group,
   * macro as the mean of the pages' rates. Null while nothing is named.
   * Names never enter P, R or F1.
   */
  readonly names: { readonly micro: number | null; readonly macro: number | null };
  /** High-confidence components pooled over the group's pages; null when none is scored. */
  readonly highConfidence: HighConfidenceStats | null;
  /** High names as reviewed, pooled; null when none is scored. */
  readonly nameReview: NameReviewStats | null;
  /** Macro scores of the group's reviewed pages on their drafts and on their reviewed labels; null without any. */
  readonly reviewEffect: { readonly pages: number; readonly draft: Scores; readonly reviewed: Scores } | null;
  readonly corrections: CorrectionSummary;
  readonly correctionsByRules: Readonly<Record<CorrectionRuleSet, CorrectionSummary>>;
}

/** Estimated corrections per page over a group: Gate 1 reads the median. */
export interface CorrectionSummary {
  readonly median: number;
  readonly mean: number;
  /** Every page's overrides pooled by kind. */
  readonly byKind: Readonly<Record<OverrideKind, number>>;
  /** Labelled components no override can bring back, pooled. */
  readonly missed: number;
  /** One-instance unlabelled components no verdict judges (optional by the convention), pooled. */
  readonly unjudged: number;
}

/** Null for an empty group: no pages, no scores (not zeros, which would read as a failure). */
export function summarise(pages: readonly EvalPageResult[]): GroupSummary | null {
  if (pages.length === 0) return null;
  const pooled = concatAlignments(pages.map((page) => page.evaluation.aligned));
  const micro = bcubed(pooled);
  const effects = pages.flatMap((page) =>
    page.reviewEffect === null ? [] : [{ draft: page.reviewEffect.draft, reviewed: page.evaluation }],
  );
  const named = pages.filter((page) => page.evaluation.acceptedNames !== null);
  const matched = named.reduce((sum, page) => sum + page.evaluation.matching.matches.length, 0);
  const accepted = named.reduce((sum, page) => sum + (page.evaluation.acceptedNames ?? 0), 0);
  const rates = named.flatMap((page) =>
    page.evaluation.nameRate === null ? [] : [page.evaluation.nameRate],
  );
  return {
    pages: pages.length,
    names: {
      micro: matched === 0 ? null : accepted / matched,
      macro: rates.length === 0 ? null : rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
    },
    highConfidence: poolHighConfidence(pages.map((page) => page.evaluation.highConfidence)),
    nameReview: poolNameReview(pages.map((page) => page.nameReview)),
    reviewEffect:
      effects.length === 0
        ? null
        : {
            pages: effects.length,
            draft: macroScores(effects.map((effect) => effect.draft)),
            reviewed: macroScores(effects.map((effect) => effect.reviewed)),
          },
    corrections: summariseCorrections(pages.map((page) => page.corrections)),
    correctionsByRules: Object.fromEntries(
      CORRECTION_RULE_SETS.map((name) => [
        name,
        summariseCorrections(pages.map((page) => page.correctionsByRules[name])),
      ]),
    ) as Record<CorrectionRuleSet, CorrectionSummary>,
    micro: { precision: micro.precision, recall: micro.recall, f1: micro.f1, ari: adjustedRandIndex(pooled) },
    macro: macroScores(pages.map((page) => page.evaluation)),
  };
}

function summariseCorrections(estimates: readonly CorrectionEstimate[]): CorrectionSummary {
  const totals = estimates.map(correctionCount);
  const byKind = Object.fromEntries(
    OVERRIDE_KINDS.map((kind) => [kind, estimates.reduce((sum, estimate) => sum + estimate.byKind[kind], 0)]),
  ) as Record<OverrideKind, number>;
  return {
    median: median(totals),
    mean: totals.reduce((sum, total) => sum + total, 0) / totals.length,
    byKind,
    missed: estimates.reduce((sum, estimate) => sum + estimate.missed.length, 0),
    unjudged: estimates.reduce((sum, estimate) => sum + estimate.unjudged.length, 0),
  };
}

/** The middle value, or the mean of the middle two; callers pass at least one value. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** The mean of pages' scores: every page weighs the same. */
function macroScores(evaluations: readonly PageEvaluation[]): Scores {
  const mean = (score: (evaluation: PageEvaluation) => number): number =>
    evaluations.reduce((sum, evaluation) => sum + score(evaluation), 0) / evaluations.length;
  return {
    precision: mean((e) => e.bcubed.precision),
    recall: mean((e) => e.bcubed.recall),
    f1: mean((e) => e.bcubed.f1),
    ari: mean((e) => e.ari),
  };
}

/**
 * The slices plan §13 reports separately: review status and tuning split.
 * Labels an AI pass reviewed are their own group, never pooled with a
 * person's review: the AI has seen how the engine behaves, so its review is
 * not the independent check plan §10 asks for.
 */
export const GROUPS = [
  { key: 'all', title: 'all pages', includes: () => true },
  {
    key: 'human-reviewed',
    title: 'reviewed labels (human)',
    includes: (page) => page.reviewerKind === 'human',
  },
  { key: 'ai-reviewed', title: 'reviewed labels (AI pass)', includes: (page) => page.reviewerKind === 'ai' },
  { key: 'draft', title: 'draft labels', includes: (page) => page.status === 'draft' },
  { key: 'tuning', title: 'tuning set', includes: (page) => page.split === 'tuning' },
  { key: 'held-out', title: 'held-out set', includes: (page) => page.split === 'held-out' },
  { key: 'fresh-held-out', title: 'fresh held-out set', includes: (page) => page.split === 'fresh-held-out' },
] as const satisfies readonly {
  key: string;
  title: string;
  includes: (page: EvalPageResult) => boolean;
}[];

export type GroupKey = (typeof GROUPS)[number]['key'];

// fromEntries types its keys as string; the map over GROUPS makes every GroupKey a key.
export const summariseGroups = (pages: readonly EvalPageResult[]): Record<GroupKey, GroupSummary | null> =>
  Object.fromEntries(GROUPS.map((group) => [group.key, summarise(pages.filter(group.includes))])) as Record<
    GroupKey,
    GroupSummary | null
  >;
