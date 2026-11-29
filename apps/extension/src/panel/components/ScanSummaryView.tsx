import { formatCount, formatDuration } from '../format';
import type { ScanOutcome } from '../use-scan';
import { SnapshotStatsView } from './SnapshotStatsView';

/** One dense line of counts and timings, with the snapshot's statistics folded away below it. */
export function ScanSummaryView({ outcome: { analysis, snapshot, timings } }: { outcome: ScanOutcome }) {
  return (
    <details className="summary">
      <summary
        data-testid="scan-timing"
        data-total-ms={timings.total.toFixed(1)}
        data-extract-ms={timings.extract.toFixed(1)}
        data-transfer-ms={timings.transfer.toFixed(1)}
        data-analyse-ms={timings.analyse.toFixed(1)}
        data-engine-ms={timings.engine.toFixed(1)}
      >
        <span>
          <strong>{formatCount(analysis.counts.components)}</strong> components ·{' '}
          {formatCount(analysis.counts.atoms)} atoms · {formatCount(analysis.counts.candidates)} candidates ·{' '}
          {formatCount(snapshot.nodes.length)} elements
        </span>
        <span className="muted" title="Extract in the page · transfer · analyse in the worker">
          {formatDuration(timings.total)} ms ({formatDuration(timings.extract)} +{' '}
          {formatDuration(timings.transfer)} + {formatDuration(timings.analyse)})
        </span>
      </summary>
      <SnapshotStatsView snapshot={snapshot} />
    </details>
  );
}
