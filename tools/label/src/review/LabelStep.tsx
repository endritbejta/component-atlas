import type { PageLabels } from '@component-atlas/schema';
import { useCallback, useMemo, useState } from 'react';
import type { NodeBox, PageData, Rect, ReviewPageData } from '../../shared/protocol';
import { entryKey, isDone, pageQueue } from '../../shared/review-queue';
import { addComponent } from '../api';
import { Canvas, type Outline } from '../components/Canvas';
import { Help } from '../components/Help';
import { Inspector } from '../components/Inspector';
import { usePointer, useShortcuts } from '../hooks';
import { selectInArea } from '../state/geometry';
import { componentOf, nextCategory, renamedId, uniqueId, withoutEmpty } from '../../shared/labels-reducer';
import { entryComponents, entryNodes, nextOpen } from '../state/review-view';
import { AddDialog, MergeDialog, PromptDialog, type NewComponent } from './dialogs';
import { EntryDetail, type FocusRequests } from './EntryDetail';
import { InstanceList } from './InstanceList';
import type { PageNavigation } from './PageReview';
import { QueueList } from './QueueList';
import { LABEL_STEP_GESTURES, LABEL_STEP_SHORTCUTS, WHILE_TYPING, type LabelStepCommand } from './shortcuts';
import type { ReviewSessionHandle } from './useReviewSession';

export interface LabelStepProps {
  readonly data: ReviewPageData;
  readonly handle: ReviewSessionHandle;
  readonly navigation: PageNavigation;
  readonly onMarkReviewed: () => void;
}

type DialogState = 'merge' | 'split' | 'add' | 'help' | null;

/** What an entry was when the reviewer opened it, to tell "kept" from "changed" when they settle it. */
interface Opened {
  readonly key: string;
  readonly labels: string;
}

const labelsText = (labels: PageLabels): string => JSON.stringify(withoutEmpty(labels).components);

/**
 * Step 1: the page's labels, entry by entry. The engine's output is never
 * shown here; the canvas draws the screenshot, the labels and what the
 * current entry is about.
 */
export function LabelStep({ data, handle, navigation, onMarkReviewed }: LabelStepProps) {
  const { session, dispatch } = handle;
  const queue = useMemo(() => pageQueue(data.items, session.labels), [data.items, session.labels]);
  const [position, setPosition] = useState(() => ({
    key: entryAt(queue, nextOpen(queue, session.review, -1) ?? 0),
    index: nextOpen(queue, session.review, -1) ?? 0,
  }));
  const [pick, setPick] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [opened, setOpened] = useState<Opened>(() => ({
    key: position.key,
    labels: labelsText(session.labels),
  }));
  const [note, setNote] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [anchor, setAnchor] = useState<NodeBox | null>(null);
  const [reveal, setReveal] = useState<{ rect: Rect; key: number } | null>(null);
  const [focus, setFocus] = useState<FocusRequests>({ rename: 0, synonyms: 0, note: 0 });

  // The entry is tracked by key, so edits that reorder the queue keep it; a vanished key keeps the position.
  const found = queue.findIndex((entry) => entryKey(entry) === position.key);
  const index = found === -1 ? Math.min(position.index, queue.length - 1) : found;
  const entry = queue[index];

  const page: PageData = useMemo(
    () => ({
      ...data.page,
      boxes: [...handle.boxes.values()].sort((a, b) => area(b) - area(a) || a.node - b.node),
    }),
    [data.page, handle.boxes],
  );
  const pointer = usePointer(page.boxes);
  const components = entry ? entryComponents(entry, session) : [];
  const active = components[Math.min(pick, components.length - 1)] ?? null;
  const nodes = useMemo(
    () => (active ? [...active.instances] : entry ? entryNodes(entry, session, data.itemNodes) : []),
    [active, entry, session, data.itemNodes],
  );
  const cursorNode = nodes[Math.min(cursor, nodes.length - 1)];

  const goTo = useCallback(
    (target: number) => {
      const next = queue[target];
      if (!next) return;
      const key = entryKey(next);
      setPosition({ key, index: target });
      setPick(0);
      setCursor(0);
      setPicked(new Set());
      setOpened({ key, labels: labelsText(session.labels) });
      setNote(next.kind === 'item' ? (session.review.items[next.item.id]?.note ?? '') : '');
      const first = entryNodes(next, session, data.itemNodes)[0];
      const box = first === undefined ? undefined : handle.boxes.get(first);
      if (box) setReveal({ rect: box.rect, key: Date.now() });
    },
    [queue, session, data.itemNodes, handle.boxes],
  );

  const moveCursor = useCallback(
    (step: 1 | -1) => {
      if (nodes.length === 0) return;
      const next = (Math.min(cursor, nodes.length - 1) + step + nodes.length) % nodes.length;
      setCursor(next);
      const node = nodes[next];
      const box = node === undefined ? undefined : handle.boxes.get(node);
      if (box) {
        setReveal({ rect: box.rect, key: Date.now() });
        pointer.pin(box);
      }
    },
    [nodes, cursor, handle.boxes, pointer],
  );

  const settle = useCallback(() => {
    if (!entry) return;
    if (entry.kind === 'item') {
      const changed = opened.key === entryKey(entry) && opened.labels !== labelsText(session.labels);
      dispatch({ type: 'decideItem', itemId: entry.item.id, outcome: changed ? 'changed' : 'kept', note });
    } else {
      dispatch({ type: 'check', componentId: entry.componentId });
    }
    const next = nextOpen(queue, session.review, index);
    if (next === null || next === index) {
      navigation.say('Every entry is done: mark the page reviewed (⇧R), then give the name verdicts (V).');
      return;
    }
    goTo(next);
  }, [entry, opened, session, note, dispatch, queue, index, navigation, goTo]);

  const rename = useCallback(
    (id: string, name: string) => {
      if (name.trim() === '') return;
      const next = renamedId(session.labels, id, name.trim());
      dispatch({ type: 'label', action: { type: 'rename', id, name } });
      if (position.key === `component:${id}`) setPosition({ key: `component:${next}`, index });
    },
    [session.labels, dispatch, position.key, index],
  );

  const toggleBox = useCallback(
    (box: NodeBox) => {
      setAnchor(box);
      if (!active) {
        navigation.say('This item names no component: press N to add one, then click its boxes.');
        return;
      }
      const inActive = componentOf(session.labels, box.node)?.id === active.id;
      dispatch({
        type: 'label',
        action: inActive
          ? { type: 'unassign', nodes: [box.node] }
          : { type: 'assign', id: active.id, nodes: [box.node] },
      });
    },
    [active, session.labels, dispatch, navigation],
  );

  const addMissing = useCallback(
    async ({ name, category, selector }: NewComponent) => {
      setDialog(null);
      const id = uniqueId(name, session.labels.components);
      if (selector === '') {
        dispatch({ type: 'label', action: { type: 'create', name, category } });
        setPosition({ key: `component:${id}`, index });
        navigation.say(`${name} added, empty: click its boxes in, or ⇧-drag around them.`);
        return;
      }
      try {
        const result = await addComponent(data.page.slug, {
          labels: withoutEmpty(session.labels),
          target: { kind: 'new', id, name, synonyms: [], category },
          source: { kind: 'selector', selector },
          notes: 'Added in review.',
        });
        handle.addBoxes(result.boxes);
        dispatch({ type: 'replaceLabels', labels: result.labels });
        setPosition({ key: `component:${id}`, index });
        navigation.say(`${name} added with ${result.added.length} instances from ${selector}.`);
      } catch (error) {
        navigation.say(`Not added: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    [session.labels, dispatch, index, navigation, data.page.slug, handle],
  );

  const run = useCallback(
    (command: LabelStepCommand) => {
      switch (command) {
        case 'next': {
          goTo(Math.min(index + 1, queue.length - 1));
          return;
        }
        case 'previous': {
          goTo(Math.max(index - 1, 0));
          return;
        }
        case 'nextPage': {
          navigation.toPage(1);
          return;
        }
        case 'previousPage': {
          navigation.toPage(-1);
          return;
        }
        case 'nextInstance': {
          moveCursor(1);
          return;
        }
        case 'previousInstance': {
          moveCursor(-1);
          return;
        }
        case 'select':
          if (cursorNode !== undefined) setPicked(toggled(picked, cursorNode));
          return;
        case 'done': {
          settle();
          return;
        }
        case 'reopen':
          if (entry?.kind === 'item') dispatch({ type: 'reopenItem', itemId: entry.item.id });
          else if (entry) dispatch({ type: 'uncheck', componentId: entry.componentId });
          return;
        case 'rename':
          if (active) setFocus((f) => ({ ...f, rename: f.rename + 1 }));
          return;
        case 'synonyms':
          if (active) setFocus((f) => ({ ...f, synonyms: f.synonyms + 1 }));
          return;
        case 'note':
          if (entry?.kind === 'item') setFocus((f) => ({ ...f, note: f.note + 1 }));
          return;
        case 'nextCategory':
        case 'previousCategory':
          if (active) {
            const step = command === 'nextCategory' ? 1 : -1;
            const category = nextCategory(active.category, step);
            dispatch({ type: 'label', action: { type: 'setCategory', id: active.id, category } });
          }
          return;
        case 'merge':
          if (active) setDialog('merge');
          return;
        case 'split':
          if (!active) return;
          if (picked.size === 0)
            navigation.say('Pick the instances to split off first: ← → to move, X to pick.');
          else setDialog('split');
          return;
        case 'add': {
          setDialog('add');
          return;
        }
        case 'delete':
          if (
            active &&
            window.confirm(`Delete ${active.name} and its ${active.instances.length} instances?`)
          ) {
            dispatch({ type: 'label', action: { type: 'delete', id: active.id } });
            navigation.say(`${active.name} deleted. Undo with ⌘Z.`);
          }
          return;
        case 'undo': {
          handle.undo();
          return;
        }
        case 'redo': {
          handle.redo();
          return;
        }
        case 'markReviewed': {
          onMarkReviewed();
          return;
        }
        case 'names': {
          navigation.toStep('names');
          return;
        }
        case 'overview': {
          navigation.toOverview();
          return;
        }
        case 'help': {
          setDialog((d) => (d === 'help' ? null : 'help'));
          return;
        }
        case 'escape':
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          setPicked(new Set());
          setAnchor(null);
          return;
      }
    },
    [
      index,
      queue.length,
      goTo,
      navigation,
      moveCursor,
      cursorNode,
      picked,
      settle,
      entry,
      dispatch,
      active,
      handle,
      onMarkReviewed,
    ],
  );

  // 1–9 choose which of an item's components the keys act on.
  const pickByDigit = useCallback(
    (event: KeyboardEvent) => {
      const digit = Number(event.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= components.length) {
        setPick(digit - 1);
        setCursor(0);
        setPicked(new Set());
      }
    },
    [components.length],
  );
  useShortcuts(LABEL_STEP_SHORTCUTS, run, {
    whileTyping: WHILE_TYPING,
    onOther: pickByDigit,
    enabled: dialog === null || dialog === 'help',
  });

  const onArea = useCallback(
    (rect: Rect, remove: boolean) => {
      const area = selectInArea(page.boxes, rect, anchor).map((box) => box.node);
      if (area.length === 0) {
        navigation.say('No boxes in that area.');
        return;
      }
      if (remove) dispatch({ type: 'label', action: { type: 'unassign', nodes: area } });
      else if (active) dispatch({ type: 'label', action: { type: 'assign', id: active.id, nodes: area } });
      else {
        navigation.say('This item names no component: press N to add one first.');
        return;
      }
      navigation.say(`${remove ? 'Removed' : 'Added'} ${area.length} boxes.`);
    },
    [page.boxes, anchor, active, dispatch, navigation],
  );

  if (!entry) return <p className="hint">This page has nothing to review: label it in the editor first.</p>;

  const activeNodes = new Set(active?.instances ?? []);
  const outlines: Outline[] = [
    ...outline(
      entryNodes(entry, session, data.itemNodes).filter((node) => !activeNodes.has(node)),
      'focus',
    ),
    ...outline([...picked], 'selected'),
    ...outline(cursorNode === undefined ? [] : [cursorNode], 'cursor'),
  ];
  function outline(list: readonly number[], tone: Outline['tone']): Outline[] {
    return list.flatMap((node) => {
      const box = handle.boxes.get(node);
      return box ? [{ node, rect: box.rect, tone }] : [];
    });
  }

  return (
    <div className="review-workspace">
      <QueueList
        queue={queue}
        index={index}
        labels={session.labels}
        review={session.review}
        onSelect={goTo}
      />
      <div className="scroller">
        <Canvas
          data={page}
          labels={session.labels}
          activeId={active?.id ?? null}
          hovered={pointer.hovered}
          anchor={anchor}
          atoms={null}
          reveal={reveal}
          dimInactive
          outlines={outlines}
          onPoint={pointer.point}
          onLeave={pointer.leave}
          onClick={() => {
            if (pointer.hovered) toggleBox(pointer.hovered);
          }}
          onArea={onArea}
        />
      </div>
      <aside className="sidebar">
        <EntryDetail
          entry={entry}
          components={components}
          active={active}
          done={isDone(entry, session.review)}
          decision={entry.kind === 'item' ? session.review.items[entry.item.id] : undefined}
          note={note}
          picked={picked.size}
          focus={focus}
          actions={{
            onPick: (at) => {
              setPick(at);
              setCursor(0);
              setPicked(new Set());
            },
            onRename: rename,
            onSynonyms: (id, synonyms) => {
              dispatch({ type: 'label', action: { type: 'setSynonyms', id, synonyms } });
            },
            onCategory: (id, category) => {
              dispatch({ type: 'label', action: { type: 'setCategory', id, category } });
            },
            onNote: setNote,
            onDone: settle,
            onReopen: () => {
              run('reopen');
            },
            onMerge: () => {
              run('merge');
            },
            onSplit: () => {
              run('split');
            },
            onAdd: () => {
              run('add');
            },
            onDelete: () => {
              run('delete');
            },
          }}
        />
        <section>
          <h2>
            Instances <kbd>←</kbd> <kbd>→</kbd> <kbd>X</kbd>
          </h2>
          <InstanceList
            title={active ? `Instances of ${active.name}` : 'Nodes this item is about'}
            nodes={nodes}
            boxes={handle.boxes}
            cursor={Math.min(cursor, nodes.length - 1)}
            picked={picked}
            onCursor={(at) => {
              setCursor(at);
              const node = nodes[at];
              const box = node === undefined ? undefined : handle.boxes.get(node);
              if (box) setReveal({ rect: box.rect, key: Date.now() });
            }}
            onTogglePick={(node) => {
              setPicked(toggled(picked, node));
            }}
          />
        </section>
        <section>
          <h2>Box under the pointer</h2>
          <Inspector box={pointer.hovered} depth={pointer.depth} labels={session.labels} atoms={null} />
        </section>
      </aside>
      {dialog === 'merge' && active && (
        <MergeDialog
          from={active}
          components={session.labels.components}
          onMerge={(into) => {
            dispatch({ type: 'merge', from: active.id, into });
            if (entry.kind === 'component') setPosition({ key: `component:${into}`, index });
            setDialog(null);
            navigation.say(`${active.name} merged. Undo with ⌘Z.`);
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'split' && active && (
        <PromptDialog
          title={`Split ${picked.size} instances off ${active.name}`}
          label="New component's name"
          initial={`${active.name}Variant`}
          hint="The picked instances move into a new component with the same category."
          onSubmit={(name) => {
            dispatch({ type: 'split', from: active.id, nodes: [...picked], name });
            setPicked(new Set());
            setDialog(null);
            navigation.say(`Split off ${name}. It is in the queue; undo with ⌘Z.`);
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'add' && (
        <AddDialog
          onAdd={(component) => void addMissing(component)}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'help' && (
        <Help
          entries={[...LABEL_STEP_GESTURES, ...LABEL_STEP_SHORTCUTS]}
          note="Label what the page shows: the engine's output appears only in step 2, after the labels are reviewed. Every change saves itself; ⌘Z undoes it."
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}

const area = (box: NodeBox): number => box.rect[2] * box.rect[3];

const entryAt = (queue: ReturnType<typeof pageQueue>, index: number): string => {
  const entry = queue[index];
  return entry ? entryKey(entry) : '';
};

function toggled(set: ReadonlySet<number>, node: number): Set<number> {
  const next = new Set(set);
  if (next.has(node)) next.delete(node);
  else next.add(node);
  return next;
}
