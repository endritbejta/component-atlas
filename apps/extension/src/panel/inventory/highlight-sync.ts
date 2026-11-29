import type { HighlightGroup, HighlightLayer, HighlightResult } from '@component-atlas/schema';
import type { LayerHighlight } from './inventory-state';

export type SendHighlight = (layer: HighlightLayer, groups: HighlightGroup[]) => Promise<HighlightResult>;

/**
 * Keeps the page's overlay layers in line with the panel's state, sending as
 * little as possible: a layer is sent only when its content changed, at most
 * one request per layer is in flight, and while one is, only the latest wish
 * is kept. Sweeping the pointer over fifty rows sends a handful of hovers, not
 * fifty, and the last one always wins.
 */
export class HighlightSync {
  readonly #layers = new Map<
    HighlightLayer,
    { sent: string; wanted: LayerHighlight | null; busy: boolean }
  >();

  constructor(
    private readonly send: SendHighlight,
    private readonly onError: (error: unknown) => void,
  ) {}

  set(layer: HighlightLayer, highlight: LayerHighlight): void {
    let entry = this.#layers.get(layer);
    if (!entry) this.#layers.set(layer, (entry = { sent: '', wanted: null, busy: false }));
    entry.wanted = highlight;
    if (!entry.busy) void this.#drain(layer, entry);
  }

  async #drain(layer: HighlightLayer, entry: { sent: string; wanted: LayerHighlight | null; busy: boolean }) {
    entry.busy = true;
    try {
      while (entry.wanted && entry.wanted.key !== entry.sent) {
        const { key, groups } = entry.wanted;
        entry.wanted = null;
        try {
          await this.send(layer, groups);
          entry.sent = key;
        } catch (error) {
          // The page keeps its previous outlines; a newer wish, if any, still gets its turn.
          this.onError(error);
        }
      }
    } finally {
      entry.busy = false;
    }
  }
}
