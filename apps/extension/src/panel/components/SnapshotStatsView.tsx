import type { SnapshotStats } from '@component-atlas/schema';
import { formatCount, formatDuration, formatKilobytes } from '../format';
import { Notice } from '../ui';

const PHASES = [
  ['stabilise', 'Waiting for the page'],
  ['deepScan', 'Deep scroll'],
  ['structure', 'Structure (pass 1)'],
  ['styles', 'Styles (pass 2)'],
  ['total', 'Total'],
] as const;

/** The snapshot's statistics; `url` is the page's history key (origin and path). */
export function SnapshotStatsView({ stats, url }: { stats: SnapshotStats; url: string }) {
  return (
    <section className="snapshot-stats" data-testid="snapshot-stats">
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
        <Notice tone="warning" role="status">
          Large page: the scan stopped at {formatCount(stats.elements)} elements.
        </Notice>
      )}
      {!stats.settled && (
        <Notice tone="warning" role="status">
          The page was still changing; the snapshot may be incomplete.
        </Notice>
      )}
      <p className="muted snapshot-stats__note">
        {stats.omitted > 0 && `${formatCount(stats.omitted)} repeated list items counted, not extracted. `}
        {stats.shadowRoots > 0 &&
          `Includes ${formatCount(stats.shadowRoots)} shadow ${stats.shadowRoots === 1 ? 'root' : 'roots'}. `}
        {url}
      </p>
    </section>
  );
}
