import { useState } from 'react';
import { ScanFailureView } from '../../panel/components/ScanFailureView';
import { ScanProgressView } from '../../panel/components/ScanProgressView';
import { ScanResultView } from '../../panel/components/ScanResultView';
import { useScan } from '../../panel/use-scan';

export function App() {
  const { state, start, cancel } = useScan();
  const [deep, setDeep] = useState(false);
  const [redactText, setRedactText] = useState(false);
  const scanning = state.status === 'scanning';
  const scan = () => void start({ deep, redactText });

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Component Atlas</h1>
        <fieldset className="options" disabled={scanning}>
          <label title="Scroll through the page first, so lazy content renders">
            <input
              type="checkbox"
              checked={deep}
              onChange={(event) => {
                setDeep(event.target.checked);
              }}
            />
            Deep
          </label>
          <label title="Leave text samples out of the snapshot">
            <input
              type="checkbox"
              checked={redactText}
              onChange={(event) => {
                setRedactText(event.target.checked);
              }}
            />
            No text
          </label>
        </fieldset>
        {scanning ? (
          <button type="button" className="secondary" onClick={cancel}>
            Cancel
          </button>
        ) : (
          <button type="button" onClick={scan}>
            Scan page
          </button>
        )}
      </header>
      {scanning && <ScanProgressView step={state.step} />}
      {state.status === 'failed' && <ScanFailureView failure={state.failure} />}
      {state.status === 'done' && (
        // Keyed by scan: a new scan starts the inventory over (cursor, pins, search).
        <ScanResultView
          key={state.outcome.page.scanId}
          outcome={state.outcome}
          pageGone={state.pageGone}
          onRescan={scan}
        />
      )}
    </div>
  );
}
