export interface ElementCount {
  elementCount: number;
  shadowRootCount: number;
}

// Structural checks rather than `instanceof`, which fails across realms (and in test DOMs).
const isShadowRoot = (root: Document | ShadowRoot): root is ShadowRoot => 'host' in root;
const isElement = (node: Node): node is Element => node.nodeType === Node.ELEMENT_NODE;

/**
 * Counts every element under `root`, descending into open shadow roots
 * (closed ones are invisible to extensions by design).
 *
 * A generator so the caller decides when to yield to the event loop: it pauses
 * every `chunkSize` elements and yields the running count.
 */
export function* countElements(
  root: Document | ShadowRoot,
  chunkSize: number,
): Generator<number, ElementCount> {
  let elementCount = 0;
  let shadowRootCount = 0;
  const pendingRoots: (Document | ShadowRoot)[] = [root];

  for (let current = pendingRoots.pop(); current; current = pendingRoots.pop()) {
    const document = isShadowRoot(current) ? current.ownerDocument : current;
    const walker = document.createTreeWalker(current, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!isElement(node)) continue; // SHOW_ELEMENT guarantees this; the guard is for the type checker
      elementCount++;
      const { shadowRoot } = node;
      if (shadowRoot) {
        shadowRootCount++;
        pendingRoots.push(shadowRoot);
      }
      if (elementCount % chunkSize === 0) yield elementCount;
    }
  }
  return { elementCount, shadowRootCount };
}
