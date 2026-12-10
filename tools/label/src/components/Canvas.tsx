import type { PageLabels } from '@component-atlas/schema';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { api, type AtomOverlay, type NodeBox, type PageData, type Rect } from '../../shared/protocol';
import { atomColour, componentColour } from '../colours';
import { areaBetween } from '../state/geometry';

/** Pointer travel, in screen px, that turns a press into a drag. */
const DRAG_THRESHOLD = 4;
/** Room left above a revealed box, in screen px, so its context stays in view. */
const REVEAL_MARGIN = 120;

/**
 * A box drawn over the page beyond the labels: what the review is looking at
 * (`focus`), instances picked for a split (`selected`), the instance the
 * keyboard cursor is on (`cursor`) and, in the name step only, the engine's
 * component (`engine`).
 */
export interface Outline {
  readonly node: number;
  readonly rect: Rect;
  readonly tone: 'focus' | 'selected' | 'cursor' | 'engine';
}

export interface CanvasProps {
  readonly data: PageData;
  readonly labels: PageLabels;
  readonly activeId: string | null;
  /** The box a click would act on. */
  readonly hovered: NodeBox | null;
  readonly anchor: NodeBox | null;
  readonly atoms: AtomOverlay | null;
  /** A box to scroll into view; the key changes on every request. */
  readonly reveal: { readonly rect: Rect; readonly key: number } | null;
  /** Draw labels other than the active component faintly, so the one under review stands out. */
  readonly dimInactive?: boolean;
  readonly outlines?: readonly Outline[];
  readonly onPoint: (x: number, y: number) => void;
  readonly onLeave: () => void;
  readonly onClick: () => void;
  readonly onArea: (area: Rect, remove: boolean) => void;
}

interface Drag {
  readonly startX: number;
  readonly startY: number;
  readonly x: number;
  readonly y: number;
  readonly remove: boolean;
  readonly moved: boolean;
}

/**
 * The page at the width of the panel: the screenshot, then, below the
 * capture's 10,000 px cut, a hatched area where boxes are drawn from
 * snapshot rects alone. Coordinates are document px times `scale`.
 */
export function Canvas(props: CanvasProps) {
  const {
    data,
    labels,
    activeId,
    hovered,
    anchor,
    atoms,
    reveal,
    dimInactive = false,
    outlines = [],
  } = props;
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry?.contentRect.width ?? 0);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const docWidth = Math.max(data.documentSize.width, data.screenshot.width, 1);
  const docHeight = Math.max(data.documentSize.height, data.screenshot.height);
  const scale = width / docWidth;
  const byNode = useMemo(() => new Map(data.boxes.map((box) => [box.node, box])), [data.boxes]);

  useEffect(() => {
    if (!reveal || !frame.current) return;
    const scroller = frame.current.parentElement;
    scroller?.scrollTo({ top: Math.max(0, reveal.rect[1] * scale - REVEAL_MARGIN) });
  }, [reveal, scale]);

  const toDocument = (event: ReactPointerEvent): [number, number] => {
    const bounds = frame.current?.getBoundingClientRect();
    if (!bounds || scale === 0) return [0, 0];
    return [(event.clientX - bounds.left) / scale, (event.clientY - bounds.top) / scale];
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const [x, y] = toDocument(event);
    setDrag({ startX: x, startY: y, x, y, remove: event.altKey, moved: false });
    if (event.shiftKey) event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const [x, y] = toDocument(event);
    if (drag && event.shiftKey) {
      const moved = drag.moved || Math.hypot(x - drag.startX, y - drag.startY) * scale > DRAG_THRESHOLD;
      setDrag({ ...drag, x, y, moved });
      return;
    }
    props.onPoint(x, y);
  };

  const onPointerUp = () => {
    if (drag?.moved) props.onArea(areaBetween(drag.startX, drag.startY, drag.x, drag.y), drag.remove);
    else if (drag) props.onClick();
    setDrag(null);
  };

  const place = ([x, y, w, h]: Rect) => ({
    left: x * scale,
    top: y * scale,
    width: w * scale,
    height: h * scale,
  });
  const belowCut = data.screenshot.height < docHeight;

  return (
    <div
      ref={frame}
      className="canvas"
      style={{ height: docHeight * scale }}
      data-testid="canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={props.onLeave}
    >
      <img
        className="screenshot"
        src={api.screenshot(data.slug)}
        alt={`Screenshot of ${data.url}`}
        draggable={false}
        style={{ width: data.screenshot.width * scale, height: data.screenshot.height * scale }}
      />
      {belowCut && (
        <div
          className="below-cut"
          style={{
            top: data.screenshot.height * scale,
            height: (docHeight - data.screenshot.height) * scale,
          }}
        >
          <span>
            Below the screenshot ({data.screenshot.height.toLocaleString()} px cut): boxes from snapshot rects
          </span>
        </div>
      )}
      {belowCut &&
        data.boxes
          .filter((box) => box.rect[1] >= data.screenshot.height)
          .map((box) => <div key={`ghost-${box.node}`} className="box ghost" style={place(box.rect)} />)}
      {atoms?.atoms.flatMap((atom) =>
        atom.instances.flatMap((node) => {
          const box = byNode.get(node);
          return box
            ? [
                <div
                  key={`atom-${atom.id}-${node}`}
                  className="box atom"
                  style={{ ...place(box.rect), borderColor: atomColour(atom.id) }}
                  title={`atom ${atom.id.slice(0, 8)} ×${atom.instances.length}`}
                />,
              ]
            : [];
        }),
      )}
      {labels.components.map((component, index) =>
        component.instances.map((node) => {
          const box = byNode.get(node);
          if (!box) return null;
          const active = component.id === activeId;
          const faint = dimInactive && !active;
          return (
            <div
              key={`label-${node}`}
              className={`box label${active ? ' active' : ''}${faint ? ' faint' : ''}`}
              data-node={node}
              data-component={component.id}
              style={{
                ...place(box.rect),
                borderColor: componentColour(index, faint ? 0.35 : 1),
                background: componentColour(index, active ? 0.18 : faint ? 0 : 0.08),
              }}
            />
          );
        }),
      )}
      {outlines.map((outline) => (
        <div
          key={`${outline.tone}-${outline.node}`}
          className={`box outline ${outline.tone}`}
          data-node={outline.node}
          data-testid={`outline-${outline.tone}`}
          style={place(outline.rect)}
        />
      ))}
      {anchor && <div className="box anchor" style={place(anchor.rect)} />}
      {hovered && !drag?.moved && (
        <div className="box hover" style={place(hovered.rect)} data-testid="hover-box">
          <span className="box-tag">
            #{hovered.node} {hovered.tag}
          </span>
        </div>
      )}
      {drag?.moved && (
        <div
          className={`box drag${drag.remove ? ' remove' : ''}`}
          style={place(areaBetween(drag.startX, drag.startY, drag.x, drag.y))}
        />
      )}
    </div>
  );
}
