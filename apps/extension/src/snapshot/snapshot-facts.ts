import type { Snapshot, SnapshotFacts, SnapshotStats } from '@component-atlas/schema';
import { digest64 } from './digest';

/**
 * What the history keeps about a snapshot instead of its nodes: their hash and
 * the statistics the panel shows. Both serialise every node, so this runs in
 * the engine's worker, where the nodes are, and never on the panel's main thread.
 */
export async function snapshotFacts(snapshot: Snapshot): Promise<SnapshotFacts> {
  return { hash: await digest64(JSON.stringify(snapshot.nodes)), stats: snapshotStats(snapshot) };
}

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
