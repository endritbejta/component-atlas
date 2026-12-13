import type { PageLabels } from '@component-atlas/schema';
import type { AtomOverlay, NodeBox } from '../../shared/protocol';
import { componentOf } from '../../shared/labels-reducer';

export interface InspectorProps {
  readonly box: NodeBox | null;
  /** Boxes under the pointer and which one is picked, for the widen/narrow hint. */
  readonly depth: { readonly index: number; readonly count: number };
  readonly labels: PageLabels;
  readonly atoms: AtomOverlay | null;
}

/** What the hovered box is: node index, tag, classes, structure, text and current label. */
export function Inspector({ box, depth, labels, atoms }: InspectorProps) {
  if (!box) return <p className="hint">Hover the page to inspect a box.</p>;
  const component = componentOf(labels, box.node);
  const atom = atoms?.atoms.find((a) => a.instances.includes(box.node));
  const [x, y, w, h] = box.rect;
  return (
    <dl className="inspector" data-testid="inspector">
      <dt>Node</dt>
      <dd>
        #{box.node} {box.tag}
        {box.candidate ? '' : ' (not a candidate)'}
      </dd>
      <dt>Classes</dt>
      <dd className="mono">{box.classes.length > 0 ? box.classes.join(' ') : '–'}</dd>
      <dt>Structure</dt>
      <dd className="mono">{box.descriptor}</dd>
      {box.text !== null && (
        <>
          <dt>Text</dt>
          <dd>“{box.text}”</dd>
        </>
      )}
      <dt>Box</dt>
      <dd className="mono">
        {x}, {y} · {w}×{h}
      </dd>
      <dt>Label</dt>
      <dd>{component ? component.name : 'not a component'}</dd>
      {atoms && (
        <>
          <dt>Atom</dt>
          <dd className="mono">{atom ? `${atom.id.slice(0, 8)} ×${atom.instances.length}` : 'none'}</dd>
        </>
      )}
      <dt>Depth</dt>
      <dd>
        {depth.index + 1} of {depth.count} under the pointer ([ wider, ] narrower)
      </dd>
    </dl>
  );
}
