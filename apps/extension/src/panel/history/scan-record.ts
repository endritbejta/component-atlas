import { DEFAULT_SETTINGS } from '@component-atlas/engine';
import type {
  PageAnalysis,
  ScanRecord,
  ScanRequest,
  ScanTimings,
  SnapshotFacts,
  SnapshotMeta,
} from '@component-atlas/schema';
import type { PageIdentity } from '@component-atlas/storage';
import { digest64 } from '../../snapshot/digest';

/** A scan as the panel describes it before the store has measured it. */
export type ScanDraft = Omit<ScanRecord, 'bytes'>;

export interface ScanFacts {
  readonly scanId: string;
  readonly page: PageIdentity;
  readonly request: ScanRequest;
  readonly meta: SnapshotMeta;
  /** The snapshot's hash and statistics, computed by the engine's worker, which holds its nodes. */
  readonly snapshot: SnapshotFacts;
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
  // The worker runs the engine's defaults; a settings UI would pass its own here.
  const settingsHash = await digest64(JSON.stringify({ scan: facts.request, engine: DEFAULT_SETTINGS }));
  return {
    id: facts.scanId,
    pageKey: facts.page.key,
    origin: facts.page.origin,
    scannedAt: Math.round(facts.scannedAt),
    engineVersion: analysis.engineVersion,
    extractorVersion: facts.meta.extractorVersion,
    settingsHash,
    snapshotHash: snapshot.hash,
    request: facts.request,
    counts: {
      components: analysis.counts.components,
      atoms: analysis.counts.atoms,
      candidates: analysis.counts.candidates,
    },
    stats: snapshot.stats,
    timings: facts.timings,
  };
}
