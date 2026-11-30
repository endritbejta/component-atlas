import type { Snapshot, SnapshotStats } from '@component-atlas/schema';

/** What the panel shows about a snapshot; saved with the scan, so a saved scan shows it without its nodes. */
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
    viewport: meta.viewport,
  };
}
