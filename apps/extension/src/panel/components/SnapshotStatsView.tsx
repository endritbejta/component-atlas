import type { Snapshot } from '@component-atlas/schema';
import { useMemo } from 'react';
import { formatCount, formatDuration, formatKilobytes } from '../format';
import { snapshotStats } from '../snapshot-stats';

const PHASES = [
  ['stabilise', 'Waiting for the page'],
  ['deepScan', 'Deep scroll'],
  ['structure', 'Structure (pass 1)'],
  ['styles', 'Styles (pass 2)'],
  ['total', 'Total'],
] as const;

export function SnapshotStatsView({ snapshot }: { snapshot: Snapshot }) {
  const stats = useMemo(() => snapshotStats(snapshot), [snapshot]);

  return (
    <section className="result" data-testid="snapshot-stats">
      <dl className="stats">
        <dt>Elements</dt>
        <dd data-testid="stat-elements">{formatCount(stats.elements)}</dd>
        <dt>Styled nodes</dt>
        <dd data-testid="stat-styled">{formatCount(stats.styled)}</dd>
        <dt>Snapshot size</dt>
        <dd data-testid="stat-size">{formatKilobytes(stats.sizeBytes)} KB</dd>
      </dl>

      <table className="timings" data-testid="stat-timings">
        <tbody>
          {PHASES.filter(([phase]) => phase !== 'deepScan' || stats.durations.deepScan > 0).map(
            ([phase, label]) => (
              <tr key={phase}>
                <th scope="row">{label}</th>
                <td>{formatDuration(stats.durations[phase])} ms</td>
              </tr>
            ),
          )}
        </tbody>
      </table>

      {stats.truncated && (
        <p className="notice">Large page: the scan stopped at {formatCount(stats.elements)} elements.</p>
      )}
      {!stats.settled && (
        <p className="notice">The page was still changing; the snapshot may be incomplete.</p>
      )}
      <p className="muted">
        {stats.omitted > 0 && `${formatCount(stats.omitted)} repeated list items counted, not extracted. `}
        {stats.shadowRoots > 0 &&
          `Includes ${formatCount(stats.shadowRoots)} shadow ${stats.shadowRoots === 1 ? 'root' : 'roots'}. `}
        {stats.url}
      </p>
    </section>
  );
}
