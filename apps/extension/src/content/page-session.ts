import { OperationError } from '@component-atlas/messaging';
import { OVERLAY_HIDE_LEASE_MS } from '../config';
import { OverlayLeases } from './capture/overlay-leases';
import { Overlay } from './overlay/overlay';
import type { ElementRegistry } from './registry/element-registry';

/**
 * The page script's state, shared by every port the panel opens: the latest
 * scan's element registry and the overlay. A new scan replaces the registry,
 * which invalidates everything addressed to the old one.
 */
export class PageSession {
  readonly overlay: Overlay;
  /** Captures in progress, each hiding the overlay until it ends. */
  readonly overlayLeases: OverlayLeases;
  #registry: ElementRegistry | null = null;
  readonly #replacedListeners = new Set<() => void>();
  #connections = 0;

  constructor(document: Document) {
    this.overlay = new Overlay(document, { shadowRoots: () => this.#registry?.shadowRoots() ?? [] });
    this.overlayLeases = new OverlayLeases(this.overlay, OVERLAY_HIDE_LEASE_MS);
  }

  /** Makes `registry` the current scan. Outlines of the previous scan point at stale ids, so they go. */
  adopt(registry: ElementRegistry): void {
    this.overlay.clear();
    this.#registry = registry;
    for (const listener of [...this.#replacedListeners]) listener();
  }

  /** The registry of scan `scanId`. @throws OperationError `stale_scan` if that is not the page's current scan */
  registryFor(scanId: string): ElementRegistry {
    if (this.#registry?.scanId !== scanId) {
      throw new OperationError(
        'stale_scan',
        'The page no longer has this scan: it was scanned again or reloaded. Scan it again.',
      );
    }
    return this.#registry;
  }

  /** Calls `listener` when a newer scan replaces the current one. */
  onScanReplaced(listener: () => void): () => void {
    this.#replacedListeners.add(listener);
    return () => {
      this.#replacedListeners.delete(listener);
    };
  }

  /**
   * Counts a connected panel. When the last one goes (the panel closed or
   * navigated), the overlay is removed so no outline outlives its panel.
   */
  connect(): () => void {
    this.#connections++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.#connections === 0) {
        this.overlayLeases.releaseAll();
        this.overlay.destroy();
      }
    };
  }
}
