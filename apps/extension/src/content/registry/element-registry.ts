import type { NodeRecord } from '@component-atlas/schema';

/** What the registry needs from the page beyond the DOM itself; injected so tests can supply their own. */
export interface RegistryHost {
  /** As the scan resolved it: the extension also reaches closed shadow roots. */
  resolveShadowRoot(element: Element): ShadowRoot | null;
  /** The structural hash the scan would give `element` now (extractor's `structuralHash`). */
  structuralHash(element: Element): number;
}

/** What a scan leaves behind for the registry, parallel arrays indexed by node id. */
export interface ScannedPage {
  nodes: readonly Pick<NodeRecord, 'parent' | 'tag'>[];
  elements: readonly Element[];
  hashes: readonly number[];
}

/**
 * Finds a scan's nodes on the live page again, by node id.
 *
 * Each node keeps a WeakRef to its element, so the registry never keeps a
 * removed subtree alive. Single-page apps often replace elements with
 * identical ones, so when a reference is gone or detached the node is
 * re-resolved from its stored selector and accepted only if its structural
 * hash still matches the scan's. Otherwise it is reported missing (null)
 * rather than guessed.
 *
 * The stored selector is a path of child-index steps from the nearest
 * ancestor that is still on the page (in the worst case, from <html>): the
 * equivalent of a `:nth-child()` chain, but one that can step into shadow
 * roots, which CSS selectors cannot cross.
 */
export class ElementRegistry {
  readonly #scanned: readonly WeakRef<Element>[];
  /** Elements found by re-resolution, which replace the scanned ones from then on. */
  readonly #replacements = new Map<number, WeakRef<Element>>();
  /** Elements that failed verification; checked once, not on every lookup. */
  readonly #rejected = new WeakSet<Element>();
  readonly #ids: WeakMap<Element, number>;
  readonly #parents: Int32Array;
  readonly #childIndex: Int32Array;
  /** 1 when the node sits at the top of its parent's shadow tree rather than among its children. */
  readonly #inShadow: Uint8Array;
  readonly #tags: readonly string[];
  readonly #hashes: Uint32Array;
  readonly #shadowHosts: readonly WeakRef<Element>[];

  /** Use RegistryBuilder, which spreads the work over the scan's chunks. */
  constructor(
    readonly scanId: string,
    readonly document: Document,
    private readonly host: RegistryHost,
    parts: RegistryParts,
  ) {
    this.#scanned = parts.scanned;
    this.#ids = parts.ids;
    this.#parents = parts.parents;
    this.#childIndex = parts.childIndex;
    this.#inShadow = parts.inShadow;
    this.#tags = parts.tags;
    this.#hashes = parts.hashes;
    this.#shadowHosts = parts.shadowHosts;
  }

  get size(): number {
    return this.#scanned.length;
  }

  has(id: number): boolean {
    return Number.isInteger(id) && id >= 0 && id < this.size;
  }

  /** The node's element on the page now, or null if it is no longer there. */
  resolve(id: number): Element | null {
    if (!this.has(id)) return null;
    const live = this.#live(id);
    if (live) return live;
    const found = this.#locate(id);
    if (found) this.#replacements.set(id, new WeakRef(found));
    return found;
  }

  /** The node id of a scanned element; re-resolved replacements are not scanned elements. */
  idOf(element: Element): number | undefined {
    return this.#ids.get(element);
  }

  /** Whether the element the scan saw for `id` has been removed from the page or collected. */
  isScannedElementGone(id: number): boolean {
    return !this.#scanned[id]?.deref()?.isConnected;
  }

  /** The scanned page's shadow roots that are still reachable, for observers that must see inside them. */
  shadowRoots(): ShadowRoot[] {
    const roots: ShadowRoot[] = [];
    for (const ref of this.#shadowHosts) {
      const host = ref.deref();
      const root = host?.isConnected ? this.host.resolveShadowRoot(host) : null;
      if (root) roots.push(root);
    }
    return roots;
  }

  #live(id: number): Element | null {
    const element = (this.#replacements.get(id) ?? this.#scanned[id])?.deref();
    return element?.isConnected ? element : null;
  }

  /** Re-resolves `id` from the nearest live ancestor, then verifies the result. */
  #locate(id: number): Element | null {
    const steps: number[] = [];
    let anchor: Element | null = null;
    for (let at = id; at >= 0; at = this.#parents[at] ?? -1) {
      if (at !== id) anchor = this.#live(at);
      if (anchor) break;
      steps.push(at);
    }

    let element = anchor;
    for (let index = steps.length - 1; index >= 0; index--) {
      const step = steps[index] ?? -1;
      element = this.#step(element, step);
      if (!element) return null;
    }
    if (!element || this.#rejected.has(element)) return null;
    if (this.host.structuralHash(element) !== this.#hashes[id]) {
      this.#rejected.add(element);
      return null;
    }
    return element;
  }

  /** The child `step` names under `parent`, or <html> for the root; null when the path breaks. */
  #step(parent: Element | null, step: number): Element | null {
    let child: Element | null | undefined;
    if (!parent) {
      child = this.document.documentElement;
    } else {
      const container = this.#inShadow[step] ? this.host.resolveShadowRoot(parent) : parent;
      child = container?.children[this.#childIndex[step] ?? UNREACHABLE] ?? null;
    }
    return child?.localName === this.#tags[step] ? child : null;
  }
}

/** A child index no element has: the path stops there. */
const UNREACHABLE = -1;

interface RegistryParts {
  scanned: WeakRef<Element>[];
  ids: WeakMap<Element, number>;
  parents: Int32Array;
  childIndex: Int32Array;
  inShadow: Uint8Array;
  tags: string[];
  hashes: Uint32Array;
  shadowHosts: WeakRef<Element>[];
}

/**
 * Builds a registry in ranges of node ids, so a 60,000-node page is indexed
 * between the scan's chunk messages instead of in one long task. Ranges must
 * come in order: a node's parent is always indexed before it.
 */
export class RegistryBuilder {
  readonly #parts: RegistryParts;
  /** Element child positions per container, filled once per container. Dropped by build(). */
  #childPositions = new Map<Element, number>();
  #indexedContainers = new WeakSet<ParentNode>();
  #shadowHostIds = new Set<number>();
  #next = 0;

  constructor(
    private readonly scanId: string,
    private readonly document: Document,
    private readonly host: RegistryHost,
    private readonly page: ScannedPage,
  ) {
    const size = page.nodes.length;
    if (page.elements.length !== size || page.hashes.length !== size) {
      throw new RangeError('Scanned nodes, elements and hashes must be parallel arrays.');
    }
    this.#parts = {
      scanned: [],
      ids: new WeakMap(),
      parents: new Int32Array(size),
      childIndex: new Int32Array(size),
      inShadow: new Uint8Array(size),
      tags: [],
      hashes: Uint32Array.from(page.hashes),
      shadowHosts: [],
    };
  }

  /** Indexes nodes up to, not including, `end`. */
  addUntil(end: number): void {
    const { nodes, elements } = this.page;
    const parts = this.#parts;
    for (let id = this.#next; id < Math.min(end, nodes.length); id++) {
      const node = nodes[id];
      const element = elements[id];
      if (!node || !element) throw new RangeError(`Node ${id} is missing.`);
      parts.scanned.push(new WeakRef(element));
      parts.ids.set(element, id);
      parts.parents[id] = node.parent;
      parts.tags.push(node.tag);

      const parentElement = elements[node.parent];
      if (!parentElement) continue; // the root
      // A node's recorded parent is its parent element, or the host when it tops a shadow tree.
      const inShadow = element.parentElement !== parentElement;
      const container = inShadow ? element.parentNode : parentElement;
      parts.inShadow[id] = inShadow ? 1 : 0;
      parts.childIndex[id] = container ? this.#positionOf(element, container) : UNREACHABLE;
      if (inShadow && !this.#shadowHostIds.has(node.parent)) {
        this.#shadowHostIds.add(node.parent);
        parts.shadowHosts.push(new WeakRef(parentElement));
      }
    }
    this.#next = Math.max(this.#next, Math.min(end, nodes.length));
  }

  build(): ElementRegistry {
    this.addUntil(this.page.nodes.length);
    this.#childPositions = new Map(); // holds strong references; not needed after the build
    return new ElementRegistry(this.scanId, this.document, this.host, this.#parts);
  }

  /**
   * The element's index among its container's element children; each container
   * is scanned once. The page keeps running while the scan streams, so an
   * element may already have moved: it then gets no path, and can only be
   * found through its own reference.
   */
  #positionOf(element: Element, container: ParentNode): number {
    if (!this.#indexedContainers.has(container)) {
      this.#indexedContainers.add(container);
      let index = 0;
      for (const child of container.children) this.#childPositions.set(child, index++);
    }
    return this.#childPositions.get(element) ?? UNREACHABLE;
  }
}
