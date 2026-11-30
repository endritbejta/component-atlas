import type { Overlay } from '../overlay/overlay';

/**
 * Hides the overlay for captures, each under a lease. A lease ends when the
 * panel releases it or after `leaseMs`, whichever is first: a panel closed
 * mid-capture never leaves the page without its outlines.
 */
export class OverlayLeases {
  readonly #active = new Map<string, () => void>();
  #next = 0;

  constructor(
    private readonly overlay: Pick<Overlay, 'suspend'>,
    private readonly leaseMs: number,
    private readonly timers: Pick<Window, 'setTimeout' | 'clearTimeout'> = globalThis,
  ) {}

  /** Hides the overlay. `wasShowing`: outlines were on screen, so wait for a paint before capturing. */
  acquire(): { lease: string; wasShowing: boolean } {
    const lease = `lease-${++this.#next}`;
    const { wasShowing, resume } = this.overlay.suspend();
    const timer = this.timers.setTimeout(() => {
      this.release(lease);
    }, this.leaseMs);
    this.#active.set(lease, () => {
      this.timers.clearTimeout(timer);
      resume();
    });
    return { lease, wasShowing };
  }

  /** Ends a lease; an unknown or expired one is ignored. */
  release(lease: string): void {
    const end = this.#active.get(lease);
    this.#active.delete(lease);
    end?.();
  }

  releaseAll(): void {
    for (const lease of [...this.#active.keys()]) this.release(lease);
  }
}
