import type { ScanResult } from '@component-atlas/schema';
import { formatCount, formatDuration } from '../format';

export function ScanResultView({ result }: { result: ScanResult }) {
  const { elementCount, shadowRootCount, durationMs, url } = result;
  return (
    <div className="result" data-testid="scan-result">
      <p>
        <strong>{formatCount(elementCount)} elements</strong> in {formatDuration(durationMs)} ms
      </p>
      <p className="muted">
        {shadowRootCount > 0 &&
          `Includes ${formatCount(shadowRootCount)} open shadow ${shadowRootCount === 1 ? 'root' : 'roots'}. `}
        {url}
      </p>
    </div>
  );
}
