import { isOperationError } from '@component-atlas/messaging';
import { scrollToOperation, type Atom, type DocumentRect, type NameEvidence } from '@component-atlas/schema';
import { useEffect, useMemo, useState } from 'react';
import { formatCount } from '../format';
import type { InventoryComponent } from '../inventory/inventory-state';
import { summariseStyle } from '../inventory/style-summary';
import type { PageClient } from '../page-client';

interface ComponentDetailViewProps {
  entry: InventoryComponent;
  /** The analysis's atoms, to describe the component's members. */
  atoms: readonly Atom[];
  page: PageClient;
  /** Changes whenever the page reports DOM changes, so instance positions are measured again. */
  pageVersion: number;
  /** The variant whose instances alone are outlined, or null for all of them. */
  selectedVariant: string | null;
  /** Selecting the selected variant again outlines every instance again. */
  onSelectVariant: (variant: string) => void;
  onBack: () => void;
}

/** `pending` until the first measure answers; `gone` once the page says the instance is no longer there. */
type InstanceRect = DocumentRect | 'pending' | 'gone';

const CONFIDENCE_COPY = { high: 'High', medium: 'Medium', low: 'Low' } as const;

/**
 * One component: its name and why, its structure, the medoid's coarse style,
 * its confidence, its variants (selecting one outlines only its instances),
 * parts and member atoms, and its instances. Clicking an instance scrolls to
 * it and pulses it.
 */
export function ComponentDetailView({
  entry: { component, colour },
  atoms,
  page,
  pageVersion,
  selectedVariant,
  onSelectVariant,
  onBack,
}: ComponentDetailViewProps) {
  const [rects, setRects] = useState<InstanceRect[]>(() => component.instances.map(() => 'pending'));
  const style = useMemo(() => summariseStyle(component.styleSignature), [component.styleSignature]);
  const members = useMemo(() => {
    const byId = new Map(atoms.map((atom) => [atom.id, atom]));
    return component.atoms.flatMap((id) => byId.get(id) ?? []);
  }, [atoms, component.atoms]);

  useEffect(() => {
    let current = true;
    page
      .measure(component.instances)
      .then((measured) => {
        if (current) setRects(measured.map((rect) => rect ?? 'gone'));
      })
      .catch(() => undefined); // the page is gone or rescanned; its notice says so
    return () => {
      current = false;
    };
  }, [page, component.instances, pageVersion]);

  const scrollTo = (index: number) => {
    const node = component.instances[index];
    if (node === undefined) return;
    page.scrollTo(node, colour).catch((error: unknown) => {
      if (isOperationError(scrollToOperation, error) && error.code === 'not_on_page') {
        setRects((previous) => previous.map((rect, at) => (at === index ? 'gone' : rect)));
      }
    });
  };

  const { confidence } = component;
  const omitted = component.instanceCount - component.instances.length;
  return (
    <section className="detail" data-testid="component-detail" data-component-id={component.id}>
      <header className="detail-head">
        <button type="button" className="ghost" onClick={onBack} title="Back to the list (Esc)">
          ‹ Components
        </button>
        <span className="swatch" style={{ background: colour }} />
        <span className="count">{formatCount(component.instanceCount)} instances</span>
      </header>

      <h2 className="detail-name" data-testid="detail-name">
        {component.name}
      </h2>
      <p className="why-name" data-testid="name-evidence">
        Why this name: {describeEvidence(component.nameEvidence)}
      </p>
      <p className="descriptor-full">{component.descriptor}</p>
      <dl className="facts">
        <dt>Category</dt>
        <dd>{component.category}</dd>
        <dt>Root</dt>
        <dd>
          <code>{`<${component.tag}>`}</code>
          {component.role && ` role=${component.role}`}
          {component.landmark && <span className="pill">landmark</span>}
        </dd>
        <dt>Confidence</dt>
        <dd
          data-testid="confidence"
          data-band={confidence.band}
          title={Object.entries(confidence.inputs)
            .map(([name, value]) => `${name} ${value.toFixed(2)}`)
            .join(' · ')}
        >
          {CONFIDENCE_COPY[confidence.band]} <span className="muted">({confidence.score.toFixed(2)})</span>
        </dd>
        {component.classTokens.length > 0 && (
          <>
            <dt>Classes</dt>
            <dd className="tokens">{component.classTokens.join(' ')}</dd>
          </>
        )}
        {component.scopeIds.length > 0 && (
          <>
            <dt>Scopes</dt>
            <dd className="tokens">{component.scopeIds.join(' ')}</dd>
          </>
        )}
      </dl>

      <h3>Style</h3>
      {style.length === 0 ? (
        <p className="muted">Not styled by the scan.</p>
      ) : (
        <dl className="facts style" data-testid="component-style">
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

      <h3>Variants</h3>
      <ul className="members" data-testid="variant-list">
        {component.variants.map((variant) => (
          <li key={variant.id}>
            <button
              type="button"
              className="variant"
              data-testid="variant"
              data-variant-id={variant.id}
              aria-pressed={selectedVariant === variant.id}
              title={
                selectedVariant === variant.id
                  ? 'Outline every instance again'
                  : 'Outline only these instances'
              }
              onClick={() => {
                onSelectVariant(variant.id);
              }}
            >
              <span className="label">{variant.label}</span>
              <span className="muted">
                {formatCount(variant.instanceCount)}
                {variant.atoms.length > 1 && ` · ${formatCount(variant.atoms.length)} atoms`}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {component.parts.length > 0 && (
        <>
          <h3>Parts</h3>
          <ul className="members" data-testid="part-list">
            {component.parts.map((part) => (
              <li key={part.id} data-testid="part">
                <span className="member-descriptor" title={part.descriptor}>
                  {part.name} <code className="muted">{part.descriptor}</code>
                </span>
                <span className="muted">
                  {formatCount(part.instanceCount)} · in {Math.round(part.coverage * 100)}%
                  {part.outside > 0 && ` · ${formatCount(part.outside)} outside`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Atoms</h3>
      <ul className="members" data-testid="atom-list">
        {members.map((atom, index) => (
          <li key={atom.id} data-testid="atom" title={atom.styleSignature}>
            <code className="member-descriptor" title={atom.descriptor}>
              {atom.descriptor}
            </code>
            <span className="muted">
              {formatCount(atom.instanceCount)}
              {index === 0 && ' · medoid'}
            </span>
          </li>
        ))}
      </ul>

      <h3>Instances</h3>
      <ol className="instances" data-testid="instance-list">
        {component.instances.map((node, index) => {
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

/** `class "nav-item" (strong rule)`, plus the qualifier when the bare name was taken. */
function describeEvidence(evidence: NameEvidence): string {
  const qualifier = evidence.qualifier === null ? '' : `; set apart by ${evidence.qualifier}`;
  return `${evidence.signal} (${evidence.strength} ${evidence.rule} rule)${qualifier}`;
}
