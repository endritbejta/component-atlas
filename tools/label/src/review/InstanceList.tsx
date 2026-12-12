import { useEffect, useRef } from 'react';
import type { NodeBox } from '../../shared/protocol';

export interface InstanceListProps {
  readonly title: string;
  readonly nodes: readonly number[];
  readonly boxes: ReadonlyMap<number, NodeBox>;
  readonly cursor: number;
  readonly picked: ReadonlySet<number>;
  readonly onCursor: (index: number) => void;
  readonly onTogglePick: (node: number) => void;
}

/**
 * The entry's instances as the DOM has them (tag, classes, structure, text),
 * beside the screenshot: ← → move the cursor, which the canvas follows, and X
 * picks an instance for a split.
 */
export function InstanceList({
  title,
  nodes,
  boxes,
  cursor,
  picked,
  onCursor,
  onTogglePick,
}: InstanceListProps) {
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);
  if (nodes.length === 0) return <p className="hint">No instances.</p>;
  return (
    <ol className="instances" aria-label={title} data-testid="instances">
      {nodes.map((node, index) => {
        const box = boxes.get(node);
        const isCursor = index === cursor;
        return (
          <li
            key={node}
            ref={isCursor ? current : undefined}
            aria-current={isCursor ? 'true' : undefined}
            className={isCursor ? 'cursor' : undefined}
            onClick={() => {
              onCursor(index);
            }}
          >
            <input
              type="checkbox"
              aria-label={`Pick #${node} for a split`}
              checked={picked.has(node)}
              onChange={() => {
                onTogglePick(node);
              }}
            />
            <span className="mono">
              #{node}{' '}
              {box
                ? `${box.tag}${box.classes
                    .slice(0, 3)
                    .map((c) => `.${c}`)
                    .join('')}`
                : ''}
            </span>
            {box && <span className="mono descriptor">{box.descriptor}</span>}
            {box?.text && <span className="text">“{box.text}”</span>}
          </li>
        );
      })}
    </ol>
  );
}
