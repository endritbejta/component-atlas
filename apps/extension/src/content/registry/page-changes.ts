import type { PageChange } from '@component-atlas/schema';
import type { ElementRegistry } from './element-registry';

export interface PageChangeOptions {
  /** Nodes the extension itself adds (the overlay host): their mutations are not page changes. */
  isOwnNode: (node: Node) => boolean;
  /** Quiet time before a burst of mutations is reported once. */
  reportAfterMs: number;
}

/**
 * Follows how much of a scan's DOM has changed since the scan, for the panel's
 * "page changed, rescan" notice. A node counts as changed once it was the
 * target of a mutation (attributes, text, children) or its scanned element is
 * no longer on the page. Shadow trees the scan walked are observed too: a
 * document observer does not see into them.
 *
 * Reports are throttled to one per burst and sent only when the count moves.
 */
export function watchPageChanges(
  registry: ElementRegistry,
  onChange: (change: PageChange) => void,
  { isOwnNode, reportAfterMs }: PageChangeOptions,
): () => void {
  const touched = new Uint8Array(registry.size);
  let lastReported = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const touch = (node: Node | null) => {
    const element = node instanceof Element ? node : (node?.parentElement ?? null);
    const id = element ? registry.idOf(element) : undefined;
    if (id !== undefined) touched[id] = 1;
  };

  const report = () => {
    timer = undefined;
    let mutatedNodes = 0;
    for (let id = 0; id < touched.length; id++) {
      if (touched[id] || registry.isScannedElementGone(id)) mutatedNodes++;
    }
    if (mutatedNodes === lastReported) return;
    lastReported = mutatedNodes;
    onChange({ mutatedNodes, mutatedRatio: touched.length ? mutatedNodes / touched.length : 0 });
  };

  const observer = new MutationObserver((records) => {
    let relevant = false;
    for (const record of records) {
      if (isOwnMutation(record, isOwnNode)) continue;
      relevant = true;
      touch(record.target);
    }
    if (relevant) timer ??= setTimeout(report, reportAfterMs);
  });
  const options: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  };
  observer.observe(registry.document, options);
  for (const root of registry.shadowRoots()) observer.observe(root, options);

  return () => {
    observer.disconnect();
    clearTimeout(timer);
  };
}

/** A mutation of the extension's own nodes, or one that only added or removed them. */
function isOwnMutation(record: MutationRecord, isOwnNode: (node: Node) => boolean): boolean {
  if (isOwnNode(record.target)) return true;
  if (record.type !== 'childList') return false;
  const changed = [...record.addedNodes, ...record.removedNodes];
  return changed.length > 0 && changed.every(isOwnNode);
}
