import { DEFAULT_SETTINGS } from '@component-atlas/engine';
import type { PageAnalysis, ScanRecord, ScanRequest, ScanTimings, Snapshot } from '@component-atlas/schema';
import type { PageIdentity } from '@component-atlas/storage';
import { snapshotStats } from '../snapshot-stats';
import { digest64 } from './digest';

/** A scan as the panel describes it before the store has measured it. */
export type ScanDraft = Omit<ScanRecord, 'bytes'>;

export interface ScanFacts {
  readonly scanId: string;
  readonly page: PageIdentity;
  readonly request: ScanRequest;
  readonly snapshot: Snapshot;
  readonly analysis: PageAnalysis;
  readonly timings: ScanTimings;
  readonly scannedAt: number;
}

/**
 * The record of one finished scan. The snapshot's nodes are not kept (they
 * hold text samples, and the analysis is what the inventory needs); their
 * hash is, so a later live scan can tell whether its node ids still match.
 */
export async function describeScan(facts: ScanFacts): Promise<ScanDraft> {
  const { snapshot, analysis } = facts;
  const [snapshotHash, settingsHash] = await Promise.all([
    digest64(JSON.stringify(snapshot.nodes)),
    // The worker runs the engine's defaults; a settings UI would pass its own here.
    digest64(JSON.stringify({ scan: facts.request, engine: DEFAULT_SETTINGS })),
  ]);
  return {
    id: facts.scanId,
    pageKey: facts.page.key,
    origin: facts.page.origin,
    scannedAt: Math.round(facts.scannedAt),
    engineVersion: analysis.engineVersion,
    extractorVersion: snapshot.meta.extractorVersion,
    settingsHash,
    snapshotHash,
    request: facts.request,
    counts: {
      components: analysis.counts.components,
      atoms: analysis.counts.atoms,
      candidates: analysis.counts.candidates,
    },
    stats: snapshotStats(snapshot),
    timings: facts.timings,
  };
}
