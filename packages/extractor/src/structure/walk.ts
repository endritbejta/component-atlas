import type { HiddenKind, NodeRecord } from '@component-atlas/schema';
import { MAX_RUN_LENGTH } from '../config';
import type { ExtractorHost } from '../host';
import type { SlicedWork } from '../slicing';
import { pickAttributes } from './attrs';
import { NO_CHILDREN, combine, foldChild, tokenHash } from './hash';
import { SECTIONING_TAGS, resolveRole } from './roles';
import { extractScopeIds } from './scope';
import { isFormControl, isSkippedTag, opaqueLeafKind, overlayKind } from './skip-rules';
import { ownText, summariseText } from './text';

export interface StructureOptions {
  redactText: boolean;
  maxElements: number;
  resolveShadowRoot: ExtractorHost['resolveShadowRoot'];
  /**
   * Walk only this element's subtree (it becomes node 0) instead of the whole
   * document. Used to recompute one node's structural hash on the live page.
   */
  root?: Element;
}

/** Pass 1's output. `elements` and `hashes` run parallel to `nodes`, for pass 2. */
export interface Structure {
  nodes: NodeRecord[];
  elements: Element[];
  hashes: number[];
  visited: number;
  shadowRoots: number;
  omitted: number;
  truncated: boolean;
}

const VISIBILITY = { checkOpacity: true, checkVisibilityCSS: true } as const;

/** A recorded node whose subtree is still being walked. */
interface OpenNode {
  id: number;
  depth: number;
  /** Children's hashes folded in order; see hash.ts. */
  childrenFold: number;
  childCount: number;
  /** Whether a sectioning element encloses this node's children (for header/footer roles). */
  sectioning: boolean;
  /** display: contents has no box, so its rect is the union of its children's. */
  boxless: boolean;
  union: [number, number, number, number] | null;
  /** Current run of structurally identical children. */
  run: { hash: number; length: number; lastKeptId: number } | null;
}

/** One TreeWalker per tree: the document, then each shadow root as its host is reached. */
interface TreeFrame {
  walker: TreeWalker;
  host: Element | null;
  hostId: number | undefined;
}

/** What the TreeWalker filter learned about the element it just accepted. */
interface Accepted {
  parentId: number;
  hidden: HiddenKind | undefined;
  boxless: boolean;
}

/**
 * Pass 1: walks the document and its shadow trees in pre-order, recording one
 * NodeRecord per visible element. Each shadow tree is walked as soon as its
 * host is recorded, so every subtree stays contiguous in `nodes`.
 *
 * Nodes are closed (leaf kind settled, hash computed) as the walk leaves
 * them, children before parents: the bottom-up pass of the plan, done in the
 * same sweep so long sibling runs can be capped while they are walked.
 *
 * Yields the number of nodes recorded so far after each element.
 */
export function* extractStructure(document: Document, options: StructureOptions): SlicedWork<Structure> {
  const view = document.defaultView;
  // A subtree walk starts below the document, so the root's <header>/<footer> role
  // must still see the sectioning elements above it, as the full walk would.
  const rootInsideSectioning = options.root ? hasSectioningAncestor(options.root) : false;
  const nodes: NodeRecord[] = [];
  const elements: Element[] = [];
  const hashes: number[] = [];
  const ids = new Map<Element, number>();
  const open: OpenNode[] = [];
  const trees: TreeFrame[] = [];
  let visited = 0;
  let shadowRoots = 0;
  let omitted = 0;
  let truncated = false;
  // Handed from the filter to the loop. A box, because TypeScript cannot see the closure assign it.
  const accepted: { facts: Accepted | null } = { facts: null };

  const filterFor =
    (host: Element | null) =>
    (element: Element): number => {
      accepted.facts = null;
      if (truncated) return NodeFilter.FILTER_REJECT;
      const tag = element.localName;
      if (isSkippedTag(tag)) return NodeFilter.FILTER_REJECT;

      const parentElement = element.parentElement ?? host;
      const parentId = parentElement ? ids.get(parentElement) : -1;
      // Only reachable if a mutation moved the element under a parent the walk never recorded.
      if (parentId === undefined) return NodeFilter.FILTER_REJECT;
      const parent = parentId >= 0 ? nodes[parentId] : undefined;
      if (parent && opaqueLeafKind(parent.tag)) return NodeFilter.FILTER_REJECT; // e.g. <svg> internals

      if (visited >= options.maxElements) {
        truncated = true;
        return NodeFilter.FILTER_REJECT;
      }
      visited++;

      // Inside a hidden overlay everything is invisible; keep it all, flagged like the overlay.
      if (parent?.hidden) {
        accepted.facts = { parentId, hidden: parent.hidden, boxless: false };
        return NodeFilter.FILTER_ACCEPT;
      }
      if (element.checkVisibility(VISIBILITY)) {
        accepted.facts = { parentId, hidden: undefined, boxless: false };
        return NodeFilter.FILTER_ACCEPT;
      }
      // checkVisibility() is false for boxless elements, but display: contents children still render.
      if (view?.getComputedStyle(element).display === 'contents') {
        accepted.facts = { parentId, hidden: undefined, boxless: true };
        return NodeFilter.FILTER_ACCEPT;
      }
      const overlay = overlayKind(element, resolveRole(element, false));
      if (overlay) {
        accepted.facts = { parentId, hidden: overlay, boxless: false };
        return NodeFilter.FILTER_ACCEPT;
      }
      return NodeFilter.FILTER_REJECT;
    };

  const enterTree = (
    root: Document | ShadowRoot | Element,
    host: Element | null,
    hostId: number | undefined,
  ) => {
    const filter = filterFor(host);
    // SHOW_ELEMENT: only elements reach the filter.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, (node) =>
      filter(node as Element),
    );
    trees.push({ walker, host, hostId });
  };

  const record = (
    element: Element,
    { parentId, hidden, boxless }: Accepted,
    shadowHost: number | undefined,
  ) => {
    const parent = open.at(-1);
    const tag = element.localName;
    const insideSectioning = parent?.sectioning ?? rootInsideSectioning;
    const role = resolveRole(element, insideSectioning);
    const leaf = opaqueLeafKind(tag) ?? null;
    // Form controls may hold what the user typed: their text is never read.
    const text = leaf || isFormControl(tag) ? '' : ownText(element);
    const id = nodes.length;

    const node: NodeRecord = {
      id,
      parent: parentId,
      depth: parent ? parent.depth + 1 : 0,
      tag,
      role,
      classes: Array.from(element.classList),
      attrs: pickAttributes(element, options.redactText),
      rect: documentRect(element, view),
      text: summariseText(text, options.redactText),
      leaf,
      scope: extractScopeIds(element),
    };
    if (hidden) node.hidden = hidden;
    if (shadowHost !== undefined) node.shadowHost = shadowHost;

    nodes.push(node);
    elements.push(element);
    hashes.push(0); // set when the node closes
    ids.set(element, id);
    open.push({
      id,
      depth: node.depth,
      childrenFold: NO_CHILDREN,
      childCount: 0,
      sectioning: insideSectioning || SECTIONING_TAGS.has(tag),
      boxless,
      union: null,
      run: null,
    });
    return node;
  };

  /** Settles a finished node, then either attaches it to its parent or, deep in a long run, drops it. */
  const close = (closing: OpenNode) => {
    const node = nodes[closing.id];
    if (!node) throw new Error(`Node ${closing.id} closed after being dropped.`);
    if (node.leaf === null && closing.childCount === 0 && node.text.kind !== 'none') node.leaf = 'text';
    if (closing.boxless && closing.union) node.rect = closing.union;
    const hash = combine(tokenHash(node.tag, node.role, node.leaf), closing.childrenFold);
    hashes[closing.id] = hash;

    const parent = open.at(-1);
    if (!parent) return;
    const run =
      parent.run?.hash === hash ? parent.run : (parent.run = { hash, length: 0, lastKeptId: closing.id });
    run.length++;
    if (run.length > MAX_RUN_LENGTH) {
      // The subtree is the tail of `nodes`: everything after it is its own descendants.
      nodes.length = closing.id;
      elements.length = closing.id;
      hashes.length = closing.id;
      const kept = nodes[run.lastKeptId];
      if (kept) kept.repeatsOmitted = (kept.repeatsOmitted ?? 0) + 1;
      omitted++;
      return;
    }
    run.lastKeptId = closing.id;
    parent.childrenFold = foldChild(parent.childrenFold, hash);
    parent.childCount++;
    if (parent.boxless) parent.union = unionRect(parent.union, node.rect);
  };

  /** Queues `element`'s shadow tree, if any, to be walked before its light-DOM children. */
  const enterShadowTree = (element: Element, node: NodeRecord) => {
    if (node.leaf) return;
    const shadowRoot = options.resolveShadowRoot(element);
    if (!shadowRoot) return;
    shadowRoots++;
    enterTree(shadowRoot, element, node.id);
  };

  const closeUntil = (parentId: number) => {
    for (let top = open.at(-1); top && top.id !== parentId; top = open.at(-1)) {
      open.pop();
      close(top);
    }
  };

  if (options.root) {
    // A TreeWalker never yields its own root: walk the root's light tree, record the
    // root by hand, then let the loop below reach its shadow tree first, as in a full walk.
    const { root } = options;
    enterTree(root, null, undefined);
    const boxless = !root.checkVisibility(VISIBILITY) && view?.getComputedStyle(root).display === 'contents';
    visited++;
    enterShadowTree(root, record(root, { parentId: -1, hidden: undefined, boxless }, undefined));
  } else {
    enterTree(document, null, undefined);
  }
  for (let tree = trees.at(-1); tree; tree = trees.at(-1)) {
    const element = tree.walker.nextNode() as Element | null; // SHOW_ELEMENT
    const facts = accepted.facts;
    if (!element || !facts) {
      trees.pop(); // this tree is done; its host stays open for its light-DOM children
      continue;
    }
    closeUntil(facts.parentId);
    enterShadowTree(element, record(element, facts, tree.hostId));
    yield nodes.length;
  }
  closeUntil(-1);

  return { nodes, elements, hashes, visited, shadowRoots, omitted, truncated };
}

/** Whether a sectioning element encloses `element`, across shadow boundaries as the walk sees them. */
function hasSectioningAncestor(element: Element): boolean {
  for (let node = composedParent(element); node; node = composedParent(node)) {
    if (SECTIONING_TAGS.has(node.localName)) return true;
  }
  return false;
}

/** The parent element, or the shadow host for the top level of a shadow tree. */
function composedParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** Border box in document coordinates, rounded to whole px so captures are byte-stable. */
function documentRect(element: Element, view: Window | null): NodeRecord['rect'] {
  const { x, y, width, height } = element.getBoundingClientRect();
  const scrollX = view?.scrollX ?? 0;
  const scrollY = view?.scrollY ?? 0;
  return [Math.round(x + scrollX), Math.round(y + scrollY), Math.round(width), Math.round(height)];
}

function unionRect(
  union: [number, number, number, number] | null,
  [x, y, width, height]: NodeRecord['rect'],
): [number, number, number, number] {
  if (width === 0 && height === 0) return union ?? [x, y, 0, 0];
  if (!union || (union[2] === 0 && union[3] === 0)) return [x, y, width, height];
  const left = Math.min(union[0], x);
  const top = Math.min(union[1], y);
  const right = Math.max(union[0] + union[2], x + width);
  const bottom = Math.max(union[1] + union[3], y + height);
  return [left, top, right - left, bottom - top];
}
