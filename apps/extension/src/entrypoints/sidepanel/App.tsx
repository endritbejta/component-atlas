import { useState } from 'react';
import { ScanFailureView } from '../../panel/components/ScanFailureView';
import { ScanProgressView } from '../../panel/components/ScanProgressView';
import { SnapshotStatsView } from '../../panel/components/SnapshotStatsView';
import { useScan } from '../../panel/use-scan';

export function App() {
  const { state, start, cancel } = useScan();
  const [deep, setDeep] = useState(false);
  const [redactText, setRedactText] = useState(false);
  const scanning = state.status === 'scanning';

  return (
    <main>
      <h1>Component Atlas</h1>
      <fieldset className="options" disabled={scanning}>
        <label>
          <input
            type="checkbox"
            checked={deep}
            onChange={(event) => {
              setDeep(event.target.checked);
            }}
          />
          Deep scan (scrolls the page to load lazy content)
        </label>
        <label>
          <input
            type="checkbox"
            checked={redactText}
            onChange={(event) => {
              setRedactText(event.target.checked);
            }}
          />
          Leave out text samples
        </label>
      </fieldset>
      <button onClick={() => void start({ deep, redactText })} disabled={scanning}>
        {scanning ? 'Scanning…' : 'Scan page'}
      </button>
      {scanning && (
        <button className="secondary" onClick={cancel}>
          Cancel
        </button>
      )}
      {scanning && <ScanProgressView step={state.step} />}
      {state.status === 'done' && <SnapshotStatsView snapshot={state.snapshot} />}
      {state.status === 'failed' && <ScanFailureView failure={state.failure} />}
    </main>
  );
}
