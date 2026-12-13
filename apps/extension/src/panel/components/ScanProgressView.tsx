import type { ScanPhase } from '@component-atlas/schema';
import { formatCount } from '../format';
import type { ScanStep } from '../scan-tab';

const PHASE_COPY: Record<ScanPhase, (done: number) => string> = {
  stabilise: () => 'Waiting for the page to settle…',
  deepScan: (screens) => `Scrolling through the page (${formatCount(screens)} screens)…`,
  structure: (nodes) => `Reading structure: ${formatCount(nodes)} elements…`,
  styles: (nodes) => `Reading styles: ${formatCount(nodes)} elements…`,
};

export function ScanProgressView({ step }: { step: ScanStep | null }) {
  if (!step) return null;
  const text =
    step.stage === 'extracting'
      ? PHASE_COPY[step.phase](step.done)
      : step.stage === 'receiving'
        ? `Receiving snapshot: ${formatCount(step.nodes)} elements…`
        : `Finding components in ${formatCount(step.nodes)} elements…`;
  return (
    <div className="progress" data-testid="scan-progress">
      <span className="progress__bar" aria-hidden="true" />
      <p className="progress__text" aria-live="polite">
        {text}
      </p>
    </div>
  );
}
