import type { ScanRecord } from '@component-atlas/schema';
import type { PageIdentity } from '@component-atlas/storage';
import { useState } from 'react';
import { formatCount, formatKilobytes, formatTime } from '../format';
import type { PageHistory } from '../history/use-page-history';

interface HistoryViewProps {
  page: PageIdentity | null;
  history: PageHistory;
  /** The scan the inventory shows, live or saved. */
  shownScanId: string | null;
  onOpen: (scanId: string) => void;
}

/**
 * The saved scans of this page (open one read-only, or delete it) and of the
 * rest of its site (listed; open the page itself to see one), and clearing
 * everything saved for the site.
 */
export function HistoryView({ page, history, shownScanId, onOpen }: HistoryViewProps) {
  const [confirming, setConfirming] = useState(false);
  if (!page) {
    return (
      <section className="history" data-testid="history">
        <p className="muted">Scan the page to see its history.</p>
      </section>
    );
  }

  const otherPages = history.sitePages.filter(({ key }) => key !== page.key);
  const scansOf = (pageKey: string) => history.siteScans.filter((scan) => scan.pageKey === pageKey);

  return (
    <section className="history" data-testid="history">
      {history.error && (
        <p className="notice" role="alert" data-testid="history-error">
          {history.error}
        </p>
      )}

      <h3>This page</h3>
      <p className="muted history-key">{page.key}</p>
      {history.pageScans.length === 0 ? (
        <p className="muted">{history.loaded ? 'No saved scans yet.' : 'Loading…'}</p>
      ) : (
        <ul className="scans" data-testid="page-scans">
          {history.pageScans.map((scan) => (
            <ScanRow
              key={scan.id}
              scan={scan}
              shown={scan.id === shownScanId}
              onOpen={() => {
                onOpen(scan.id);
              }}
              onDelete={() => void history.remove(scan.id)}
            />
          ))}
        </ul>
      )}

      {otherPages.length > 0 && (
        <>
          <h3>Elsewhere on {page.origin}</h3>
          <ul className="site-pages" data-testid="site-pages">
            {otherPages.map(({ key }) => (
              <li key={key}>
                <p className="history-key">{new URL(key).pathname}</p>
                <ul className="scans">
                  {scansOf(key).map((scan) => (
                    <ScanRow key={scan.id} scan={scan} onDelete={() => void history.remove(scan.id)} />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="history-actions">
        {confirming ? (
          <>
            <span>Delete every scan and override saved for {page.origin}?</span>
            <button
              type="button"
              className="danger"
              data-testid="confirm-clear-site"
              onClick={() => {
                setConfirming(false);
                void history.clearSite();
              }}
            >
              Delete
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep
            </button>
          </>
        ) : (
          <button
            type="button"
            className="secondary"
            data-testid="clear-site"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Clear site data
          </button>
        )}
      </div>
    </section>
  );
}

interface ScanRowProps {
  scan: ScanRecord;
  shown?: boolean;
  /** Only this page's scans open: a scan of another page belongs with that page. */
  onOpen?: () => void;
  onDelete: () => void;
}

function ScanRow({ scan, shown = false, onOpen, onDelete }: ScanRowProps) {
  return (
    <li className={`scan${shown ? ' shown' : ''}`} data-testid="history-scan" data-scan-id={scan.id}>
      <span className="scan-time">{formatTime(scan.scannedAt)}</span>
      <span
        className="muted"
        title={`engine ${scan.engineVersion} · ${formatKilobytes(scan.bytes)} KB saved`}
      >
        {formatCount(scan.counts.components)} components · {formatCount(scan.stats.elements)} elements
        {scan.request.deep && ' · deep'}
      </span>
      {onOpen && (
        <button type="button" className="link" data-testid="open-scan" disabled={shown} onClick={onOpen}>
          {shown ? 'Shown' : 'Open'}
        </button>
      )}
      <button
        type="button"
        className="link"
        data-testid="delete-scan"
        aria-label={`Delete the scan from ${formatTime(scan.scannedAt)}`}
        onClick={onDelete}
      >
        Delete
      </button>
    </li>
  );
}
