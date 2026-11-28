import type { Snapshot } from '@component-atlas/schema';

export interface SnapshotStats {
  elements: number;
  styled: number;
  omitted: number;
  shadowRoots: number;
  /** UTF-8 size of the snapshot as JSON: what storing or exporting it costs. */
  sizeBytes: number;
  durations: Snapshot['meta']['durations'];
  truncated: boolean;
  settled: boolean;
  url: string;
}

export function snapshotStats({ meta, nodes }: Snapshot): SnapshotStats {
  return {
    elements: nodes.length,
    styled: meta.counts.styled,
    omitted: meta.counts.omitted,
    shadowRoots: meta.counts.shadowRoots,
    sizeBytes: new TextEncoder().encode(JSON.stringify({ meta, nodes })).byteLength,
    durations: meta.durations,
    truncated: meta.truncated,
    settled: meta.settled,
    url: meta.url,
  };
}
