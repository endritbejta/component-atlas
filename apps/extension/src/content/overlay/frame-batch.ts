/** What made the overlay's boxes go stale since the last frame. */
export interface StaleBoxes {
  /** Layout may have changed anywhere (resize, mutation, new boxes): re-measure everything. */
  all: boolean;
  /** The window scrolled: only boxes of sticky elements can have moved. */
  windowScrolled: boolean;
  /** Inner containers that scrolled: only their descendants can have moved. */
  containers: Set<Element>;
}

/**
 * Collects invalidations and runs one re-measuring pass per animation frame,
 * however many scroll, resize and mutation events arrive in between.
 */
export class FrameBatch {
  #pending: StaleBoxes | null = null;
  #frame = 0;

  constructor(
    private readonly view: Window,
    private readonly flush: (stale: StaleBoxes) => void,
  ) {}

  invalidateAll(): void {
    this.#queue().all = true;
  }

  windowScrolled(): void {
    this.#queue().windowScrolled = true;
  }

  containerScrolled(container: Element): void {
    this.#queue().containers.add(container);
  }

  cancel(): void {
    this.view.cancelAnimationFrame(this.#frame);
    this.#pending = null;
  }

  #queue(): StaleBoxes {
    if (!this.#pending) {
      this.#pending = { all: false, windowScrolled: false, containers: new Set() };
      this.#frame = this.view.requestAnimationFrame(() => {
        const stale = this.#pending;
        this.#pending = null;
        if (stale) this.flush(stale);
      });
    }
    return this.#pending;
  }
}
