import type { NodeRecord } from '@component-atlas/schema';
import { ARRANGEMENT_TOLERANCE_PX, MEDIA_MIN_AREA_SHARE } from '../config';
import type { LogicalTree } from '../tree/logical-tree';
import type { SnapshotTree } from '../tree/snapshot-tree';

/**
 * How a candidate lays its content out on screen (plan §6.10: "same
 * skeleton, different purpose"). Two card layouts built from the same parts
 * (image, headline, teaser) share their shingles and often their classes,
 * the site telling them apart by a layout modifier; what still differs is
 * where things sit. Read from rects, not from `display`, because a row can
 * be a flexbox, a grid or two floats.
 *
 * - `flow`: how the children follow each other: side by side (`row`), one
 *   under the other (`column`), or both (`grid`); null with fewer than two
 *   visible children.
 * - `media`: where the largest image sits in the box: on `top`, at the
 *   `bottom`, at the `start` or `end` of a row, `behind` the text (it fills
 *   the box), or `none` when there is no image worth the name.
 */
export interface Arrangement {
  readonly flow: Flow | null;
  readonly media: MediaPlacement;
}

/** Nothing to place: no two visible children, no image. */
export const NO_ARRANGEMENT: Arrangement = { flow: null, media: 'none' };

export type Flow = 'row' | 'column' | 'grid';
export type MediaPlacement = 'top' | 'bottom' | 'start' | 'end' | 'behind' | 'none';

type Rect = NodeRecord['rect'];

const MEDIA_LEAVES: ReadonlySet<string> = new Set(['img', 'video', 'canvas']);

export function arrangementOf(logical: LogicalTree, id: number): Arrangement {
  return { flow: flowOf(logical, id), media: mediaPlacement(logical, id) };
}

const isVisible = (rect: Rect): boolean => rect[2] > 0 && rect[3] > 0;

function flowOf(logical: LogicalTree, id: number): Flow | null {
  const rects = logical
    .childrenOf(id)
    .map((child) => logical.tree.nodes[child]?.rect)
    .filter((rect): rect is Rect => rect !== undefined && isVisible(rect));
  let beside = 0;
  let below = 0;
  for (let i = 1; i < rects.length; i++) {
    const previous = rects[i - 1];
    const next = rects[i];
    if (!previous || !next) continue;
    if (next[1] >= previous[1] + previous[3] - ARRANGEMENT_TOLERANCE_PX) below += 1;
    else if (!overlapsHorizontally(previous, next)) beside += 1;
    // Overlapping boxes (a badge laid over an image) follow neither way.
  }
  if (beside + below === 0) return null;
  if (beside === 0) return 'column';
  return below === 0 ? 'row' : 'grid';
}

const overlapsHorizontally = (a: Rect, b: Rect): boolean =>
  b[0] < a[0] + a[2] - ARRANGEMENT_TOLERANCE_PX && b[0] + b[2] > a[0] + ARRANGEMENT_TOLERANCE_PX;

/** The largest image below the node, decoration-sized ones aside, placed by the widest margin it leaves. */
function mediaPlacement(logical: LogicalTree, id: number): MediaPlacement {
  const { nodes, children } = logical.tree;
  const box = nodes[id]?.rect;
  if (!box) return 'none';
  const largest = largestMediaOf(logical.tree);
  let media: Rect | null = null;
  for (const child of children[id] ?? []) {
    const candidate = nodes[largest[child] ?? -1]?.rect;
    if (candidate && (!media || area(candidate) > area(media))) media = candidate;
  }
  if (!media || area(media) < MEDIA_MIN_AREA_SHARE * area(box)) return 'none';

  const slack = 2 * ARRANGEMENT_TOLERANCE_PX;
  const margins: readonly (readonly [MediaPlacement, number])[] = [
    // The side with the most room left is where the text goes: room below means the image is on top.
    ['top', box[1] + box[3] - (media[1] + media[3])],
    ['bottom', media[1] - box[1]],
    ['start', box[0] + box[2] - (media[0] + media[2])],
    ['end', media[0] - box[0]],
  ];
  if (margins.every(([, room]) => room <= slack)) return 'behind';
  let best = margins[0] ?? ['none', 0];
  for (const margin of margins) if (margin[1] > best[1]) best = margin;
  return best[0];
}

/**
 * Per node, the largest visible image in its subtree, itself included, or
 * -1. Every candidate asks for its own subtree, so one reverse pass (children
 * have larger ids) answers them all instead of a scan per candidate.
 */
function largestMediaOf(tree: SnapshotTree): Int32Array {
  let largest = largestMediaCache.get(tree);
  if (largest) return largest;
  const { nodes, children } = tree;
  largest = new Int32Array(nodes.length).fill(-1);
  for (let id = nodes.length - 1; id >= 0; id--) {
    const node = nodes[id];
    let best = node && isVisible(node.rect) && isMedia(node) ? id : -1;
    for (const child of children[id] ?? []) {
      const below = largest[child] ?? -1;
      if (below >= 0 && (best < 0 || area(nodes[below]?.rect ?? EMPTY) > area(nodes[best]?.rect ?? EMPTY)))
        best = below;
    }
    largest[id] = best;
  }
  largestMediaCache.set(tree, largest);
  return largest;
}

const largestMediaCache = new WeakMap<SnapshotTree, Int32Array>();
const EMPTY: Rect = [0, 0, 0, 0];

const isMedia = (node: NodeRecord): boolean =>
  (node.leaf !== null && MEDIA_LEAVES.has(node.leaf)) || node.tag === 'picture';

const area = (rect: Rect): number => rect[2] * rect[3];

/** The key profiles count arrangements by, to pick the one most of an atom's members share. */
export const arrangementKey = ({ flow, media }: Arrangement): string => `${flow ?? '-'}/${media}`;

/**
 * Agreement of two arrangements in [0, 1]: the share of the facts either
 * shows (a flow, an image) on which both agree; null when neither shows
 * any, so a leaf or a bare link pair is judged on the other signals alone.
 */
export function arrangementSimilarity(a: Arrangement, b: Arrangement): number | null {
  let facts = 0;
  let agreed = 0;
  if (a.flow !== null || b.flow !== null) {
    facts += 1;
    if (a.flow === b.flow) agreed += 1;
  }
  if (a.media !== 'none' || b.media !== 'none') {
    facts += 1;
    if (a.media === b.media) agreed += 1;
  }
  return facts === 0 ? null : agreed / facts;
}
