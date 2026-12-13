import type { PageAnalysis } from '@component-atlas/schema';
import { formatCount, formatDuration } from '../format';
import { Icon, StatTile } from '../ui';
import type { ScanDraft } from '../history/scan-record';
import { SnapshotStatsView } from './SnapshotStatsView';

interface ScanSummaryViewProps {
  analysis: PageAnalysis;
  scan: ScanDraft;
}

/** The counts and timings as one row of tiles, with the snapshot's statistics folded away below it. */
export function ScanSummaryView({ analysis, scan: { stats, timings, pageKey } }: ScanSummaryViewProps) {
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
        <StatTile icon="components" value={formatCount(analysis.counts.components)} label="Components" />
        <StatTile icon="atoms" value={formatCount(analysis.counts.atoms)} label="Atoms" />
        <StatTile icon="candidates" value={formatCount(analysis.counts.candidates)} label="Candidates" />
        <StatTile icon="elements" value={formatCount(stats.elements)} label="Elements" />
        <StatTile
          icon="timer"
          value={`${formatDuration(timings.total)} ms`}
          label={`${formatDuration(timings.extract)} + ${formatDuration(timings.transfer)} + ${formatDuration(timings.analyse)}`}
          title="Extract in the page · transfer · analyse in the worker"
        />
        <span className="summary__toggle" title="Snapshot details">
          <Icon name="chevronDown" />
        </span>
      </summary>
      <SnapshotStatsView stats={stats} url={pageKey} />
    </details>
  );
}
