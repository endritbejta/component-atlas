import type { PageLabels } from '@component-atlas/schema';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtomOverlay, NodeBox, PageData, Rect } from '../shared/protocol';
import { fetchAtoms, saveLabels } from './api';
import { Canvas } from './components/Canvas';
import { ComponentList } from './components/ComponentList';
import { Help } from './components/Help';
import { Inspector } from './components/Inspector';
import { commandFor, type Command } from './shortcuts';
import { boxesAt, selectInArea } from './state/geometry';
import {
  componentOf,
  labelsReducer,
  nextCategory,
  renamedId,
  uniqueId,
  withoutEmpty,
  type LabelsAction,
} from './state/labels-reducer';

const REVIEWER_KEY = 'atlas-labels.reviewer';

interface PointerStack {
  readonly boxes: readonly NodeBox[];
  /** Which of `boxes` (smallest first) is picked; `[` and `]` move it. */
  readonly index: number;
}

const serialise = (labels: PageLabels): string => JSON.stringify(withoutEmpty(labels));

function readReviewer(): string {
  try {
    return localStorage.getItem(REVIEWER_KEY) ?? '';
  } catch {
    return ''; // storage blocked: the name just is not remembered
  }
}

export interface EditorProps {
  readonly data: PageData;
  readonly onDirtyChange: (dirty: boolean) => void;
}

/** Labelling one page. Every label edit goes through `labelsReducer`. */
export function Editor({ data, onDirtyChange }: EditorProps) {
  const [labels, setLabels] = useState(data.labels);
  const [savedAs, setSavedAs] = useState(() => serialise(data.labels));
  const [activeId, setActiveId] = useState<string | null>(data.labels.components[0]?.id ?? null);
  const [stack, setStack] = useState<PointerStack>({ boxes: [], index: 0 });
  const [anchor, setAnchor] = useState<NodeBox | null>(null);
  const [atoms, setAtoms] = useState<AtomOverlay | null>(null);
  const atomsCache = useRef<AtomOverlay | null>(null);
  const [help, setHelp] = useState(false);
  const [message, setMessage] = useState(data.saved ? '' : 'No labels.json yet: the first save creates it.');
  const [renameRequest, setRenameRequest] = useState(0);
  const [reveal, setReveal] = useState<{ node: number; key: number } | null>(null);
  const [reviewer, setReviewer] = useState(readReviewer);
  const reviewerInput = useRef<HTMLInputElement>(null);
  const gotoInput = useRef<HTMLInputElement>(null);

  const dirty = serialise(labels) !== savedAs;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const dispatch = useCallback((action: LabelsAction) => {
    setLabels((current) => labelsReducer(current, action));
  }, []);
  const hovered = stack.boxes[stack.index] ?? null;
  const byNode = useMemo(() => new Map(data.boxes.map((box) => [box.node, box])), [data.boxes]);
  const active = labels.components.find((c) => c.id === activeId) ?? null;

  const save = useCallback(
    async (next: PageLabels) => {
      try {
        const toSave = withoutEmpty(next);
        await saveLabels(data.slug, toSave);
        setSavedAs(serialise(toSave));
        setMessage(`Saved ${toSave.components.length} components (${toSave.status}).`);
      } catch (error) {
        setMessage(`Not saved: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    [data.slug],
  );

  /** Creates a component and makes it active; returns its id. */
  const create = useCallback(
    (nodes: readonly number[] = []): string => {
      const name = `Component ${labels.components.length + 1}`;
      const id = uniqueId(name, labels.components);
      dispatch({ type: 'create', name, category: 'other' });
      if (nodes.length > 0) dispatch({ type: 'assign', id, nodes });
      setActiveId(id);
      setRenameRequest((n) => n + 1);
      return id;
    },
    [labels.components, dispatch],
  );

  const rename = useCallback(
    (id: string, name: string) => {
      if (name.trim() === '') return;
      const next = renamedId(labels, id, name.trim());
      dispatch({ type: 'rename', id, name });
      setActiveId((current) => (current === id ? next : current));
    },
    [labels, dispatch],
  );

  const toggle = useCallback(
    (box: NodeBox) => {
      setAnchor(box);
      if (!active) {
        create([box.node]);
        return;
      }
      if (componentOf(labels, box.node)?.id === active.id) dispatch({ type: 'unassign', nodes: [box.node] });
      else dispatch({ type: 'assign', id: active.id, nodes: [box.node] });
    },
    [active, labels, create, dispatch],
  );

  const onArea = useCallback(
    (area: Rect, remove: boolean) => {
      const nodes = selectInArea(data.boxes, area, anchor).map((box) => box.node);
      if (nodes.length === 0) {
        setMessage('No boxes in that area.');
        return;
      }
      if (remove) dispatch({ type: 'unassign', nodes });
      else if (active) dispatch({ type: 'assign', id: active.id, nodes });
      else create(nodes);
      setMessage(
        `${remove ? 'Removed' : 'Added'} ${nodes.length} boxes${anchor ? ` like #${anchor.node}` : ''}.`,
      );
    },
    [data.boxes, anchor, active, dispatch, create],
  );

  const toggleAtoms = useCallback(async () => {
    if (atoms) {
      setAtoms(null);
      return;
    }
    try {
      atomsCache.current ??= await fetchAtoms(data.slug);
      setAtoms(atomsCache.current);
    } catch (error) {
      setMessage(`Cannot load atoms: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [atoms, data.slug]);

  const markReviewed = useCallback(() => {
    const name = reviewer.trim();
    if (name === '') {
      setMessage('Enter your name as reviewer first.');
      reviewerInput.current?.focus();
      return;
    }
    const next = labelsReducer(labels, { type: 'markReviewed', reviewer: name });
    setLabels(next);
    void save(next);
  }, [reviewer, labels, save]);

  const run = useCallback(
    (command: Command) => {
      const components = labels.components;
      const activeIndex = components.findIndex((c) => c.id === activeId);
      const select = (index: number) => {
        const next = components[(index + components.length) % components.length];
        if (next) setActiveId(next.id);
      };
      switch (command) {
        case 'newComponent':
          return void create();
        case 'rename': {
          setRenameRequest((n) => n + 1);
          return;
        }
        case 'nextCategory':
        case 'previousCategory':
          if (active) {
            const step = command === 'nextCategory' ? 1 : -1;
            dispatch({ type: 'setCategory', id: active.id, category: nextCategory(active.category, step) });
          }
          return;
        case 'deleteComponent':
          if (
            active &&
            window.confirm(`Delete ${active.name} and its ${active.instances.length} instances?`)
          ) {
            dispatch({ type: 'delete', id: active.id });
            setActiveId(components.find((c) => c.id !== active.id)?.id ?? null);
          }
          return;
        case 'nextComponent': {
          select(activeIndex + 1);
          return;
        }
        case 'previousComponent': {
          select(activeIndex - 1);
          return;
        }
        case 'widen': {
          setStack((s) => ({ ...s, index: Math.min(s.index + 1, s.boxes.length - 1) }));
          return;
        }
        case 'narrow': {
          setStack((s) => ({ ...s, index: Math.max(s.index - 1, 0) }));
          return;
        }
        case 'toggleHovered':
          if (hovered) toggle(hovered);
          return;
        case 'removeHovered':
          if (hovered) dispatch({ type: 'unassign', nodes: [hovered.node] });
          return;
        case 'toggleAtoms':
          return void toggleAtoms();
        case 'goToNode':
          gotoInput.current?.focus();
          return gotoInput.current?.select();
        case 'save':
          return void save(labels);
        case 'markReviewed': {
          markReviewed();
          return;
        }
        case 'help': {
          setHelp((open) => !open);
          return;
        }
        case 'escape':
          setHelp(false);
          {
            setAnchor(null);
            return;
          }
      }
    },
    [labels, activeId, active, hovered, create, dispatch, toggle, toggleAtoms, save, markReviewed],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = commandFor(event);
      if (!command) {
        // 1–9 pick a component directly.
        const digit = Number(event.key);
        if (!isTyping(event) && Number.isInteger(digit) && digit >= 1 && digit <= 9) {
          const component = labels.components[digit - 1];
          if (component) setActiveId(component.id);
        }
        return;
      }
      // While typing, only save and escape act; every other key is text.
      if (isTyping(event) && command !== 'save' && command !== 'escape') return;
      event.preventDefault();
      run(command);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [run, labels.components]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  const goTo = (value: string) => {
    const node = Number(value);
    const box = byNode.get(node);
    if (!box) {
      setMessage(`Node ${value} is not a candidate or labelled node on this page.`);
      return;
    }
    setStack({ boxes: [box], index: 0 });
    setAnchor(box);
    setReveal({ node, key: Date.now() });
  };

  const instanceCount = labels.components.reduce((sum, c) => sum + c.instances.length, 0);

  return (
    <div className="editor">
      <div className="toolbar">
        <span className={`status ${labels.status}`} data-testid="status">
          {labels.status === 'reviewed' ? `reviewed by ${labels.reviewedBy ?? ''}` : 'draft'}
        </span>
        <span>
          {labels.components.length} components · {instanceCount} instances
        </span>
        <span className={dirty ? 'dirty' : 'clean'} data-testid="save-state">
          {dirty ? 'unsaved' : 'saved'}
        </span>
        <button type="button" onClick={() => void save(labels)} disabled={!dirty}>
          Save <kbd>⌘S</kbd>
        </button>
        <label>
          Reviewer
          <input
            ref={reviewerInput}
            aria-label="Reviewer"
            value={reviewer}
            onChange={(event) => {
              setReviewer(event.target.value);
              try {
                localStorage.setItem(REVIEWER_KEY, event.target.value);
              } catch {
                // storage blocked: keep the name for this session only
              }
            }}
          />
        </label>
        <button type="button" onClick={markReviewed}>
          Mark reviewed <kbd>⇧R</kbd>
        </button>
        <label>
          Node
          <input
            ref={gotoInput}
            aria-label="Go to node"
            inputMode="numeric"
            size={6}
            onKeyDown={(event) => {
              if (event.key === 'Enter') goTo(event.currentTarget.value);
            }}
          />
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={atoms !== null}
            onChange={() => void toggleAtoms()}
            aria-label="Show atoms"
          />
          Engine atoms <kbd>A</kbd>
        </label>
        <button
          type="button"
          onClick={() => {
            setHelp(true);
          }}
        >
          Shortcuts <kbd>?</kbd>
        </button>
        <span className="message" role="status">
          {message}
        </span>
      </div>
      <div className="workspace">
        <div className="scroller">
          <Canvas
            data={data}
            labels={labels}
            activeId={activeId}
            hovered={hovered}
            anchor={anchor}
            atoms={atoms}
            reveal={reveal}
            onPoint={(x, y) => {
              setStack((previous) => {
                const boxes = boxesAt(data.boxes, x, y);
                const same = boxes[0]?.node === previous.boxes[0]?.node;
                return { boxes, index: same ? Math.min(previous.index, boxes.length - 1) : 0 };
              });
            }}
            onLeave={() => {
              setStack({ boxes: [], index: 0 });
            }}
            onClick={() => {
              if (hovered) toggle(hovered);
            }}
            onArea={onArea}
          />
        </div>
        <aside className="sidebar">
          <section>
            <h2>
              Components <kbd>N</kbd>
            </h2>
            <ComponentList
              labels={labels}
              activeId={activeId}
              renameRequest={renameRequest}
              onSelect={setActiveId}
              onRename={rename}
              dispatch={dispatch}
            />
          </section>
          <section>
            <h2>Box</h2>
            <Inspector
              box={hovered}
              depth={{ index: stack.index, count: stack.boxes.length }}
              labels={labels}
              atoms={atoms}
            />
          </section>
          <section>
            <h2>Page notes</h2>
            <textarea
              aria-label="Page notes"
              defaultValue={labels.notes}
              onBlur={(event) => {
                if (event.target.value !== labels.notes)
                  dispatch({ type: 'setNotes', notes: event.target.value });
              }}
            />
          </section>
        </aside>
      </div>
      {help && (
        <Help
          onClose={() => {
            setHelp(false);
          }}
        />
      )}
    </div>
  );
}

const isTyping = (event: KeyboardEvent): boolean =>
  event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
