import type { ScanTimings, SnapshotMeta } from '@component-atlas/schema';
import { SCAN_MEASURE_PREFIX } from '../config';

/** The stages of a scan as the panel sees them, each recorded as a User Timing measure. */
export type ScanStage = 'collect' | 'analyse' | 'render';

/**
 * What the total measure carries in its `detail`: the scan's timings, the
 * extractor's own phases and the size of the snapshot. Benchmarks read it
 * with `performance.getEntriesByName(SCAN_MEASURE_PREFIX)`.
 */
export interface ScanMeasureDetail {
  timings: ScanTimings;
  /** Time from the analysis arriving to the inventory's first painted frame. */
  renderMs: number;
  phases: SnapshotMeta['durations'];
  nodes: number;
}

/**
 * Records one scan as User Timing measures in the panel: a measure per stage
 * (`component-atlas:scan:collect`, `:analyse`, `:render`) and the end-to-end
 * `component-atlas:scan`, from the click to the inventory's first painted
 * frame. They show in DevTools' Performance panel, and the benchmark reads
 * them, so it times exactly what the product does.
 */
export class ScanTimeline {
  readonly startedAt = performance.now();
  #analysedAt: number | null = null;
  #summary: Omit<ScanMeasureDetail, 'renderMs'> | null = null;
  #rendered = false;

  /** Extraction in the page plus the snapshot's transfer: everything before the engine. */
  collected(at: number): void {
    measure('collect', this.startedAt, at);
  }

  analysed(start: number, end: number, summary: Omit<ScanMeasureDetail, 'renderMs'>): void {
    measure('analyse', start, end);
    this.#analysedAt = end;
    this.#summary = summary;
  }

  /**
   * Call once the inventory has committed. Waits for the frame to be painted
   * (a task queued from the next animation frame runs after it), then records
   * `render` and the total. Only the first call counts.
   */
  rendered(): void {
    if (this.#rendered || this.#analysedAt === null || this.#summary === null) return;
    this.#rendered = true;
    const analysedAt = this.#analysedAt;
    const summary = this.#summary;
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        const end = performance.now();
        measure('render', analysedAt, end);
        const detail: ScanMeasureDetail = { ...summary, renderMs: end - analysedAt };
        performance.measure(SCAN_MEASURE_PREFIX, { start: this.startedAt, end, detail });
        channel.port1.close();
      };
      channel.port2.postMessage(null);
    });
  }
}

function measure(stage: ScanStage, start: number, end: number): void {
  performance.measure(`${SCAN_MEASURE_PREFIX}:${stage}`, { start, end });
}
