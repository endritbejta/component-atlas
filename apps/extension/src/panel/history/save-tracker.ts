/**
 * Promises of scans being saved, by scan id, handed out before or after the
 * save starts: React runs a child's effects before its parent's, so the
 * thumbnails of a scan ask for its save before the panel has begun it.
 */
export class SaveTracker {
  readonly #saves = new Map<string, { promise: Promise<boolean>; settle: (saved: boolean) => void }>();

  /** Resolves true once the scan is saved, false if saving it failed. The same promise per scan. */
  whenSaved(scanId: string): Promise<boolean> {
    return this.#entry(scanId).promise;
  }

  settle(scanId: string, saved: boolean): void {
    this.#entry(scanId).settle(saved);
  }

  #entry(scanId: string) {
    let entry = this.#saves.get(scanId);
    if (!entry) {
      let settle: (saved: boolean) => void = () => undefined;
      const promise = new Promise<boolean>((resolve) => {
        settle = resolve;
      });
      this.#saves.set(scanId, (entry = { promise, settle }));
    }
    return entry;
  }
}
