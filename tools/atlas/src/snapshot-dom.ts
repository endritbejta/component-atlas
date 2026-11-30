import type { NodeRecord, Snapshot } from '@component-atlas/schema';
import { Window, type Document, type Element } from 'happy-dom';
import { AtlasError } from './errors';

/** Carries each element's snapshot index, so a CSS match maps back to a node id. */
const NODE_ATTRIBUTE = 'data-atlas-node';

/**
 * The snapshot's nodes rebuilt as a detached DOM, queried with CSS selectors.
 * Labels point at node indices, but a person reading a screenshot thinks in
 * DevTools selectors; this turns one into the other. Only what the snapshot
 * kept is matchable: tags, classes and the kept attributes, never text or
 * attributes the extractor dropped (`id`, most `aria-*`).
 */
export interface SnapshotDom {
  /**
   * Node ids that match `selector`, ascending.
   * @throws AtlasError `bad_args` when the selector does not parse
   */
  select(selector: string): number[];
  /** Ids of `root`'s descendants (not `root` itself) that match `selector`, ascending. */
  selectWithin(root: number, selector: string): number[];
}

export function snapshotDom(snapshot: Snapshot): SnapshotDom {
  const window = new Window();
  const document = window.document;
  // Nodes are pre-ordered and every parent precedes its children, so one pass builds the tree.
  const elements: Element[] = [];
  for (const node of snapshot.nodes) {
    const element = node.parent === -1 ? document.documentElement : document.createElement(safeTag(node));
    element.setAttribute(NODE_ATTRIBUTE, String(node.id));
    if (node.classes.length > 0) element.setAttribute('class', node.classes.join(' '));
    for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, value);
    if (node.parent === -1) {
      element.replaceChildren();
    } else {
      const parent = elements[node.parent];
      if (!parent) throw new AtlasError('fixture_unreadable', `node ${node.id} precedes its parent`);
      parent.appendChild(element);
    }
    elements[node.id] = element;
  }

  const query = (scope: Document | Element, selector: string): number[] => {
    let matches: Iterable<Element>;
    try {
      matches = scope.querySelectorAll(selector);
    } catch (error) {
      throw new AtlasError('bad_args', `not a valid CSS selector: ${selector}`, { cause: error });
    }
    return [...matches].map((element) => Number(element.getAttribute(NODE_ATTRIBUTE))).sort((a, b) => a - b);
  };

  return {
    select: (selector) => query(document, selector),
    selectWithin: (root, selector) => {
      const element = elements[root];
      if (!element) throw new AtlasError('bad_args', `node ${root} is not in the snapshot`);
      return query(element, selector);
    },
  };
}

/**
 * `createElement` rejects names HTML parsing accepts (SVG's `foreignObject`
 * is fine, but stray `:` or digits-first names are not). Such nodes stay in
 * the tree under a neutral tag so their descendants remain selectable.
 */
function safeTag(node: NodeRecord): string {
  return /^[a-z][a-z0-9-]*$/i.test(node.tag) ? node.tag : 'x-atlas-unknown';
}
