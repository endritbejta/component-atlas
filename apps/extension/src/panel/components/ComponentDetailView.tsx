import { isOperationError } from '@component-atlas/messaging';
import { scrollToOperation, type Atom, type DocumentRect, type NameEvidence } from '@component-atlas/schema';
import type { ComponentMarks } from '@component-atlas/inventory';
import { useEffect, useMemo, useState } from 'react';
import { formatCount } from '../format';
import type { InventoryComponent } from '../inventory/inventory-state';
import { BAND_COPY, describeHighShortfall } from '../inventory/confidence-copy';
import { summariseStyle } from '../inventory/style-summary';
import type { ComponentEdits } from '../overrides/use-component-edits';
import type { PageClient } from '../page-client';
import type { ThumbnailImage } from '../thumbnails/thumbnail-session';
import type { Thumbnails } from '../thumbnails/use-thumbnails';
import { Badge, Button, Notice } from '../ui';
import { ComponentEditBar } from './ComponentEditBar';
import { ThumbnailSlot } from './ThumbnailSlot';

interface ComponentDetailViewProps {
  entry: InventoryComponent;
  /** The analysis's atoms, to describe the component's members. */
  atoms: readonly Atom[];
  /** Null when the live page cannot show this scan's instances. */
  page: PageClient | null;
  /** Changes whenever the page reports DOM changes, so instance positions are measured again. */
  pageVersion: number;
  /** The variant whose instances alone are outlined, or null for all of them. */
  selectedVariant: string | null;
  /** Selecting the selected variant again outlines every instance again. */
  onSelectVariant: (variant: string) => void;
  onBack: () => void;
  /** Rename, hide, merge and split; null for a saved scan, which is read-only. */
  edits: ComponentEdits | null;
  /** The other components of the inventory, to merge one into this. */
  others: readonly InventoryComponent[];
  thumbnails: Thumbnails;
}

/**
 * `pending` until the first measure answers; `gone` once the page says the
 * instance is no longer there; `offline` when no live page can be asked.
 */
type InstanceRect = DocumentRect | 'pending' | 'gone' | 'offline';

/**
 * One component: its name and why, its structure, the medoid's coarse style,
 * its confidence, its variants (selecting one outlines only its instances),
 * parts and member atoms, and its instances. Clicking an instance scrolls to
 * it and pulses it. With `edits`, it also renames, hides, merges and splits.
 */
export function ComponentDetailView({
  entry,
  atoms,
  page,
  pageVersion,
  selectedVariant,
  onSelectVariant,
  onBack,
  edits,
  others,
  thumbnails,
}: ComponentDetailViewProps) {
  const { component, colour, marks } = entry;
  const { reveal } = thumbnails;
  const revealHere = reveal
    ? (image: ThumbnailImage) => {
        reveal(image, colour);
      }
    : undefined;
  const [rects, setRects] = useState<InstanceRect[]>(() =>
    component.instances.map(() => (page ? 'pending' : 'offline')),
  );
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const style = useMemo(() => summariseStyle(component.styleSignature), [component.styleSignature]);
  const members = useMemo(() => {
    const byId = new Map(atoms.map((atom) => [atom.id, atom]));
    return component.atoms.flatMap((id) => byId.get(id) ?? []);
  }, [atoms, component.atoms]);

  useEffect(() => {
    if (!page) return;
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
    if (node === undefined || !page) return;
    page.scrollTo(node, colour).catch((error: unknown) => {
      if (isOperationError(scrollToOperation, error) && error.code === 'not_on_page') {
        setRects((previous) => previous.map((rect, at) => (at === index ? 'gone' : rect)));
      }
    });
  };

  const { confidence } = component;
  const shortfall = describeHighShortfall(confidence);
  const omitted = component.instanceCount - component.instances.length;
  const split = (atomIds: readonly string[]) => {
    if (edits) void edits.split(component.id, atomIds).then(setEditMessage);
  };
  // The medoid is what the component is: it stays, and the variant holding it with it.
  const splittable = edits !== null && component.atoms.length > 1;
  return (
    <section className="detail" data-testid="component-detail" data-component-id={component.id}>
      <header className="detail-head">
        <Button variant="ghost" icon="chevronLeft" onClick={onBack} title="Back to the list (Esc)">
          Components
        </Button>
        <span className="count">{formatCount(component.instanceCount)} instances</span>
      </header>

      <h2 className="detail-name" data-testid="detail-name">
        <span className="swatch" style={{ background: colour }} />
        {component.name}
        {marks.hidden && <Badge>hidden</Badge>}
      </h2>
      <ThumbnailSlot
        view={thumbnails.componentView(component)}
        size="detail"
        label={component.name}
        onReveal={revealHere}
      />
      <p className="why-name" data-testid="name-evidence">
        {describeName(component.nameEvidence, marks)}
      </p>
      <EditNotes marks={marks} />
      {edits && (
        <ComponentEditBar
          key={component.id}
          entry={entry}
          others={others}
          edits={edits}
          onResult={setEditMessage}
        />
      )}
      {editMessage && (
        <Notice tone="error" role="alert" testId="edit-error">
          {editMessage}
        </Notice>
      )}
      <p className="descriptor-full">{component.descriptor}</p>
      <dl className="facts">
        <dt>Category</dt>
        <dd>{component.category}</dd>
        <dt>Root</dt>
        <dd>
          <code>{`<${component.tag}>`}</code>
          {component.role && ` role=${component.role}`}
          {component.landmark && <Badge>landmark</Badge>}
        </dd>
        <dt>Confidence</dt>
        <dd
          data-testid="confidence"
          data-band={confidence.band}
          title={Object.entries(confidence.inputs)
            // Inputs added by later engine versions are absent from scans saved before them.
            .flatMap(([name, value]) => (value === undefined ? [] : [`${name} ${value.toFixed(2)}`]))
            .join(' · ')}
        >
          <span className={`band band--${confidence.band}`}>{BAND_COPY[confidence.band]}</span>{' '}
          <span className="muted">({confidence.score.toFixed(2)})</span>
          {shortfall && (
            <span className="muted band-why" data-testid="confidence-why">
              {shortfall}
            </span>
          )}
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

      <h3 className="section-title">Style</h3>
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

      <h3 className="section-title">Variants</h3>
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
              <ThumbnailSlot
                view={thumbnails.variantView(variant)}
                size="variant"
                label={`${component.name}, ${variant.label}`}
              />
              <span className="label">{variant.label}</span>
              <span className="muted">
                {formatCount(variant.instanceCount)}
                {variant.atoms.length > 1 && ` · ${formatCount(variant.atoms.length)} atoms`}
              </span>
            </button>
            {splittable && !variant.atoms.includes(component.id) && (
              <Button
                variant="link"
                data-testid="split-variant"
                title="Make this variant a component of its own"
                onClick={() => {
                  split(variant.atoms);
                }}
              >
                Split off
              </Button>
            )}
          </li>
        ))}
      </ul>

      {component.parts.length > 0 && (
        <>
          <h3 className="section-title">Parts</h3>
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

      <h3 className="section-title">Atoms</h3>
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
            {splittable && index > 0 && (
              <Button
                variant="link"
                data-testid="split-atom"
                title="Make this atom a component of its own"
                onClick={() => {
                  split([atom.id]);
                }}
              >
                Split off
              </Button>
            )}
          </li>
        ))}
      </ul>

      <h3 className="section-title">Instances</h3>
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
                disabled={rect === 'gone' || rect === 'offline'}
                onClick={() => {
                  scrollTo(index);
                }}
              >
                <span className="index">{index + 1}</span>
                {rect === 'gone' ? (
                  <span className="muted">instance no longer on page</span>
                ) : rect === 'offline' ? (
                  <span className="muted">not on the live page</span>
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

/** Why the component has its name: the engine's evidence, or the user's edit. */
function describeName(evidence: NameEvidence, marks: ComponentMarks): string {
  if (marks.renamedFrom !== null) return `Renamed by you; it was ${marks.renamedFrom}.`;
  if (marks.splitFrom !== null) return `Split off ${marks.splitFrom} by you.`;
  return `Why this name: ${describeEvidence(evidence)}`;
}

/** What the user's merges and splits changed, under the name. */
function EditNotes({ marks }: { marks: ComponentMarks }) {
  if (marks.mergedFrom.length === 0 && marks.splitInto.length === 0) return null;
  return (
    <p className="muted edit-notes" data-testid="edit-notes">
      {marks.mergedFrom.length > 0 && `Merged in by you: ${marks.mergedFrom.join(', ')}. `}
      {marks.splitInto.length > 0 && `Split off by you: ${marks.splitInto.join(', ')}.`}
    </p>
  );
}
