import { ScanFailureView } from '../../panel/components/ScanFailureView';
import { ScanResultView } from '../../panel/components/ScanResultView';
import { formatCount } from '../../panel/format';
import { useScan } from '../../panel/use-scan';

export function App() {
  const { state, start, cancel } = useScan();
  const scanning = state.status === 'scanning';

  return (
    <main>
      <h1>Component Atlas</h1>
      <button onClick={() => void start()} disabled={scanning}>
        {scanning ? 'Scanning…' : 'Scan page'}
      </button>
      {scanning && (
        <button className="secondary" onClick={cancel}>
          Cancel
        </button>
      )}
      {scanning && state.elementsSoFar > 0 && (
        <p className="result">{formatCount(state.elementsSoFar)} elements so far…</p>
      )}
      {state.status === 'done' && <ScanResultView result={state.result} />}
      {state.status === 'failed' && <ScanFailureView failure={state.failure} />}
    </main>
  );
}
