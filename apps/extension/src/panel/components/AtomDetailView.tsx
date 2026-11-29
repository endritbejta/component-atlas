import { isOperationError } from '@component-atlas/messaging';
import { scrollToOperation, type DocumentRect } from '@component-atlas/schema';
import { useEffect, useMemo, useState } from 'react';
import { formatCount } from '../format';
import type { InventoryAtom } from '../inventory/inventory-state';
import { summariseStyle } from '../inventory/style-summary';
import type { PageClient } from '../page-client';

interface AtomDetailViewProps {
  entry: InventoryAtom;
  page: PageClient;
  /** Changes whenever the page reports DOM changes, so instance positions are measured again. */
  pageVersion: number;
  onBack: () => void;
}

/** `pending` until the first measure answers; `gone` once the page says the instance is no longer there. */
type InstanceRect = DocumentRect | 'pending' | 'gone';

/** One atom: its structure, coarse style and instances. Clicking an instance scrolls to it and pulses it. */
export function AtomDetailView({ entry: { atom, colour }, page, pageVersion, onBack }: AtomDetailViewProps) {
  const [rects, setRects] = useState<InstanceRect[]>(() => atom.instances.map(() => 'pending'));
  const style = useMemo(() => summariseStyle(atom.styleSignature), [atom.styleSignature]);

  useEffect(() => {
    let current = true;
    page
      .measure(atom.instances)
      .then((measured) => {
        if (current) setRects(measured.map((rect) => rect ?? 'gone'));
      })
      .catch(() => undefined); // the page is gone or rescanned; its notice says so
    return () => {
      current = false;
    };
  }, [page, atom.instances, pageVersion]);

  const scrollTo = (index: number) => {
    const node = atom.instances[index];
    if (node === undefined) return;
    page.scrollTo(node, colour).catch((error: unknown) => {
      if (isOperationError(scrollToOperation, error) && error.code === 'not_on_page') {
        setRects((previous) => previous.map((rect, at) => (at === index ? 'gone' : rect)));
      }
    });
  };

  const omitted = atom.instanceCount - atom.instances.length;
  return (
    <section className="detail" data-testid="atom-detail" data-atom-id={atom.id}>
      <header className="detail-head">
        <button type="button" className="ghost" onClick={onBack} title="Back to the list (Esc)">
          ‹ Components
        </button>
        <span className="swatch" style={{ background: colour }} />
        <span className="count">{formatCount(atom.instanceCount)} instances</span>
      </header>

      <h2 className="descriptor-full">{atom.descriptor}</h2>
      <dl className="facts">
        <dt>Root</dt>
        <dd>
          <code>{`<${atom.tag}>`}</code>
          {atom.role && ` role=${atom.role}`}
          {atom.landmark && <span className="pill">landmark</span>}
        </dd>
        <dt>Shape</dt>
        <dd>
          <code>{atom.shapeHash}</code>
        </dd>
        {atom.classTokens.length > 0 && (
          <>
            <dt>Classes</dt>
            <dd className="tokens">{atom.classTokens.join(' ')}</dd>
          </>
        )}
        {atom.scopeIds.length > 0 && (
          <>
            <dt>Scopes</dt>
            <dd className="tokens">{atom.scopeIds.join(' ')}</dd>
          </>
        )}
      </dl>

      <h3>Style</h3>
      {style.length === 0 ? (
        <p className="muted">Not styled by the scan.</p>
      ) : (
        <dl className="facts style" data-testid="atom-style">
          {style.map(({ label, value, swatch }) => (
            <div key={label} className="fact">
              <dt>{label}</dt>
              <dd>
                {swatch && <span className="swatch small" style={{ background: swatch }} />}
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <h3>Instances</h3>
      <ol className="instances" data-testid="instance-list">
        {atom.instances.map((node, index) => {
          const rect = rects[index] ?? 'pending';
          return (
            <li key={node}>
              <button
                type="button"
                className="instance"
                data-testid="instance"
                data-node={node}
                data-state={typeof rect === 'string' ? rect : 'present'}
                data-rect={typeof rect === 'string' ? undefined : rect.join(' ')}
                disabled={rect === 'gone'}
                onClick={() => {
                  scrollTo(index);
                }}
              >
                <span className="index">{index + 1}</span>
                {rect === 'gone' ? (
                  <span className="muted">instance no longer on page</span>
                ) : rect === 'pending' ? (
                  <span className="muted">…</span>
                ) : (
                  <>
                    <span>
                      {Math.round(rect[2])}×{Math.round(rect[3])}
                    </span>
                    <span className="muted">
                      at {Math.round(rect[0])}, {Math.round(rect[1])}
                    </span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {omitted > 0 && (
        <p className="muted">
          {formatCount(omitted)} more in long runs of identical items: counted, not extracted.
        </p>
      )}
    </section>
  );
}
