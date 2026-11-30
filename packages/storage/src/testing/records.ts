import { REJECTION_REASONS, type PageAnalysis, type ScanRecord } from '@component-atlas/schema';
import type { NewScan, NewThumbnail } from '../store';

/** An empty but valid analysis; `padding` grows it, for the size cap. */
export function analysis(padding = 0): PageAnalysis {
  return {
    engineVersion: `0.3.0${'+'.repeat(padding)}`,
    counts: {
      nodes: 1,
      logicalNodes: 1,
      candidates: 0,
      groups: 0,
      atoms: 0,
      clusters: 0,
      components: 0,
      parts: 0,
      frames: 0,
    },
    rejected: Object.fromEntries(REJECTION_REASONS.map((reason) => [reason, 0])) as PageAnalysis['rejected'],
    timings: { tree: 0, candidates: 0, fingerprints: 0, atoms: 0, clustering: 0, refine: 0, total: 0 },
    components: [],
    atoms: [],
  };
}

export function newScan(
  id: string,
  { page = 'https://shop.example.com/', scannedAt = 1_000, padding = 0 } = {},
): NewScan {
  const origin = new URL(page).origin;
  const scan: Omit<ScanRecord, 'bytes'> = {
    id,
    pageKey: page,
    origin,
    scannedAt,
    engineVersion: '0.3.0',
    extractorVersion: '0.2.0',
    settingsHash: '0123456789abcdef',
    snapshotHash: 'fedcba9876543210',
    request: { deep: false, redactText: false },
    counts: { components: 0, atoms: 0, candidates: 0 },
    stats: {
      elements: 10,
      styled: 2,
      omitted: 0,
      shadowRoots: 0,
      sizeBytes: 1000,
      durations: { stabilise: 1, deepScan: 0, structure: 1, styles: 1, total: 3 },
      truncated: false,
      settled: true,
      viewport: { width: 1280, height: 800 },
    },
    timings: { total: 10, extract: 3, transfer: 2, analyse: 5, engine: 4 },
  };
  return { scan, analysis: analysis(padding) };
}

/** A thumbnail of `atomId` whose image is `bytes` bytes long (the bytes are not a real image). */
export function newThumbnail(atomId: string, bytes = 100, node = 1): NewThumbnail {
  return {
    atomId,
    node,
    width: 32,
    height: 20,
    partial: false,
    mime: 'image/webp',
    data: new Uint8Array(bytes).fill(7),
    capturedAt: 2_000,
  };
}

/** A 16-hex-digit atom id from a small number. */
export const atom = (n: number): string => n.toString(16).padStart(16, '0');
