import type { EngineSettings } from '../config';
import { isInteractive, isLandmark } from '../candidates/rules';
import { nodeFacts } from '../candidates/select';
import { hasVisibleBox } from '../normalise/style-facts';
import { nodeLabel } from '../normalise/token';
import { normaliseClasses, type NormalisedClasses } from '../normalise/classes/normalise-classes';
import type { LogicalTree } from '../tree/logical-tree';
import { describeStructure } from './descriptor';
import { computeShapeHashes } from './shape-hash';
import { pathShingles } from './shingles';
import { styleSignature } from './style-signature';

/** A candidate with everything grouping, similarity and naming need (plan §6.5). */
export interface Candidate {
  /** Logical node id: the innermost node of its wrapper chain. */
  readonly node: number;
  /** Outermost node of the wrapper chain (equal to `node` without wrappers). */
  readonly outer: number;
  readonly tag: string;
  readonly role: string | null;
  readonly landmark: boolean;
  /**
   * An atomic control: a button, input, tab, switch and the like, or a link
   * drawn as a visible box (background, border, shadow, radius). Plan §6.7
   * keeps these top-level even when they sit once inside every card, because
   * they are reused on their own.
   */
  readonly control: boolean;
  /** Label of the logical parent (`ul`, `div`), '' for the root: a consistency signal for confidence. */
  readonly context: string;
  /** Exact grouping key, part 1. */
  readonly shapeHash: string;
  /** Exact grouping key, part 2. */
  readonly styleSignature: string;
  /** For approximate similarity (Jaccard, MinHash), sorted. */
  readonly shingles: readonly string[];
  readonly descriptor: string;
  /** Normalised classes of the whole wrapper chain: a wrapper's `product-tile` names the card it wraps. */
  readonly classes: NormalisedClasses;
  /** Identical siblings after this one that the extractor counted but did not record. */
  readonly omittedRepeats: number;
}

export function fingerprintCandidates(
  logical: LogicalTree,
  candidateIds: readonly number[],
  settings: EngineSettings,
): Candidate[] {
  const hashes = computeShapeHashes(logical, settings.shapeHashDepth);
  const { nodes } = logical.tree;

  return candidateIds.map((id) => {
    const node = nodes[id];
    if (!node) throw new RangeError(`No node ${id}`);
    const outer = logical.outerOf[id] ?? id;
    // A wrapper chain is a run of single children, so in pre-order its ids are consecutive: outer..id.
    const chain = nodes.slice(outer, id + 1);
    // The parent of the chain's outermost node is a logical node: were it a wrapper, it would be in the chain.
    const parent = nodes[nodes[outer]?.parent ?? -1];
    return {
      node: id,
      outer,
      tag: node.tag,
      role: node.role,
      landmark: isLandmark(node),
      control: isControl(logical, id),
      context: parent ? nodeLabel(parent) : '',
      shapeHash: hashes.at(id, settings.shapeHashDepth),
      styleSignature: styleSignature(node.style),
      shingles: pathShingles(logical, id, settings.shingleDepth),
      descriptor: describeStructure(logical, hashes, id),
      classes: normaliseClasses(
        chain.flatMap((n) => n.classes),
        chain.flatMap((n) => n.scope),
      ),
      omittedRepeats: nodes[outer]?.repeatsOmitted ?? 0,
    };
  });
}

function isControl(logical: LogicalTree, id: number): boolean {
  const facts = nodeFacts(logical, id);
  return isInteractive(facts) && (facts.node.role !== 'link' || hasVisibleBox(facts.node.style));
}
