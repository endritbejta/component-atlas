/** How much history the store keeps. The extension sets it in its config.ts. */
export interface RetentionPolicy {
  /** Scans kept per page; the oldest beyond it are evicted. */
  readonly maxScansPerPage: number;
  /** Total size of all scans, their analyses and thumbnails; the oldest scans go first beyond it. */
  readonly maxTotalBytes: number;
  /**
   * Image bytes one scan's thumbnails may take. Thumbnails beyond it are not
   * saved, so a page with hundreds of components cannot crowd out history.
   */
  readonly maxThumbnailBytesPerScan: number;
}

/** What retention needs to know of a scan. */
export interface RetainedScan {
  readonly id: string;
  readonly pageKey: string;
  readonly scannedAt: number;
  readonly bytes: number;
}

/** Newest first; ties (the same millisecond) by id, so eviction is deterministic. */
const newestFirst = (a: RetainedScan, b: RetainedScan) =>
  b.scannedAt - a.scannedAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/**
 * The scans to evict, oldest first: those beyond the per-page limit, then the
 * oldest others until the total fits. The scan just saved is never chosen:
 * `keep` names it. Pure, so the policy is tested without a database.
 */
export function planEviction<Scan extends RetainedScan>(
  scans: readonly Scan[],
  policy: Pick<RetentionPolicy, 'maxScansPerPage' | 'maxTotalBytes'>,
  keep: string,
): Scan[] {
  const evicted = new Set<Scan>();
  const byPage = new Map<string, Scan[]>();
  for (const scan of scans) byPage.set(scan.pageKey, [...(byPage.get(scan.pageKey) ?? []), scan]);
  // The scan just saved takes one of its page's places, whatever its time says.
  const keptFirst = (a: Scan, b: Scan) => Number(b.id === keep) - Number(a.id === keep) || newestFirst(a, b);
  for (const pageScans of byPage.values()) {
    pageScans
      .sort(keptFirst)
      .slice(policy.maxScansPerPage)
      .forEach((scan) => evicted.add(scan));
  }

  const oldestFirst = scans
    .filter((scan) => !evicted.has(scan))
    .sort(newestFirst)
    .reverse();
  let total = oldestFirst.reduce((sum, scan) => sum + scan.bytes, 0);
  for (const scan of oldestFirst) {
    if (total <= policy.maxTotalBytes) break;
    if (scan.id === keep) continue;
    evicted.add(scan);
    total -= scan.bytes;
  }
  return [...evicted]
    .filter((scan) => scan.id !== keep)
    .sort(newestFirst)
    .reverse();
}
