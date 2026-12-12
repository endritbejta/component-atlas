import type { NameVerdict, NameVerdictKind } from '@component-atlas/schema';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  HighNameCandidate,
  NamesData,
  NodeBox,
  PageData,
  Rect,
  VerdictResolution,
} from '../../shared/protocol';
import { addComponent, fetchNames } from '../api';
import { Canvas, type Outline } from '../components/Canvas';
import { Help } from '../components/Help';
import { usePointer, useShortcuts } from '../hooks';
import { uniqueId, withoutEmpty } from '../state/labels-reducer';
import { PromptDialog } from './dialogs';
import type { PageNavigation } from './PageReview';
import { ProgressBar } from './ProgressBar';
import { NAME_STEP_SHORTCUTS, WHILE_TYPING, type NameStepCommand } from './shortcuts';
import type { ReviewSessionHandle } from './useReviewSession';

export interface NameStepProps {
  readonly slug: string;
  readonly page: PageData;
  readonly handle: ReviewSessionHandle;
  readonly reviewer: string;
  readonly navigation: PageNavigation;
}

/**
 * Step 2, after the labels are reviewed: the engine's High components that
 * match no label. For each, the reviewer says whether it is a real component
 * and whether its name is one they accept; a real one can join the labels in
 * one key. The engine's output is shown here and nowhere else.
 */
export function NameStep({ slug, page, handle, reviewer, navigation }: NameStepProps) {
  const [names, setNames] = useState<NamesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { addBoxes } = handle;
  useEffect(() => {
    let current = true;
    fetchNames(slug).then(
      (loaded) => {
        if (!current) return;
        addBoxes(loaded.boxes);
        setNames(loaded);
      },
      (e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      current = false;
    };
  }, [slug, addBoxes]);

  if (error !== null) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  if (names === null) return <p className="hint">Running the engine on {slug}…</p>;
  return (
    <NameVerdicts
      names={names}
      page={page}
      handle={handle}
      reviewer={reviewer}
      navigation={navigation}
      slug={slug}
    />
  );
}

function NameVerdicts({
  names,
  page,
  handle,
  reviewer,
  navigation,
  slug,
}: NameStepProps & { readonly names: NamesData }) {
  const { session, dispatch, addBoxes } = handle;
  const candidates = names.components;
  const verdictOf = useMemo(
    () => new Map(session.verdicts.map((verdict) => [verdict.component.id, verdict])),
    [session.verdicts],
  );
  const [index, setIndex] = useState(() => {
    const first = candidates.findIndex((c) => !isJudged(c, verdictOf.get(c.id)));
    return first === -1 ? 0 : first;
  });
  const [cursor, setCursor] = useState(0);
  const [dialog, setDialog] = useState<'rename' | 'help' | null>(null);
  const [reveal, setReveal] = useState<{ rect: Rect; key: number } | null>(null);
  const boxesPage: PageData = useMemo(
    () => ({
      ...page,
      boxes: [...handle.boxes.values()].sort((a, b) => area(b) - area(a) || a.node - b.node),
    }),
    [page, handle.boxes],
  );
  const pointer = usePointer(boxesPage.boxes);
  const candidate = candidates[index];
  const verdict = candidate ? verdictOf.get(candidate.id) : undefined;
  const judged = candidates.filter((c) => isJudged(c, verdictOf.get(c.id))).length;

  const show = useCallback(
    (target: number, instance = 0) => {
      const next = candidates[target];
      if (!next) return;
      setIndex(target);
      setCursor(instance);
      const node = next.instances[instance];
      const box = node === undefined ? undefined : handle.boxes.get(node);
      if (box) setReveal({ rect: box.rect, key: Date.now() });
    },
    [candidates, handle.boxes],
  );

  const advance = useCallback(() => {
    for (let step = 1; step <= candidates.length; step += 1) {
      const target = (index + step) % candidates.length;
      const next = candidates[target];
      if (next && !isJudged(next, verdictOf.get(next.id)) && target !== index) {
        show(target);
        return;
      }
    }
    navigation.say('Every High component on this page has a verdict. G goes back to the page list.');
  }, [candidates, index, verdictOf, show, navigation]);

  const judge = useCallback(
    (kind: NameVerdictKind, rightName: string | null = null) => {
      if (!candidate) return;
      if (reviewer.trim() === '') {
        navigation.say('Enter your name as reviewer first.');
        return;
      }
      dispatch({
        type: 'verdict',
        verdict: verdictFor(candidate, names.engineVersion, kind, rightName, reviewer.trim(), verdict),
      });
      advance();
    },
    [candidate, reviewer, navigation, dispatch, names.engineVersion, verdict, advance],
  );

  const addToLabels = useCallback(async () => {
    if (!candidate) return;
    if (verdict?.verdict === 'not-component') {
      navigation.say('A non-component is not added to the labels.');
      return;
    }
    if (verdict?.addedAs && session.labels.components.some((c) => c.id === verdict.addedAs)) {
      navigation.say(`Already in the labels as ${verdict.addedAs}.`);
      return;
    }
    if (reviewer.trim() === '') {
      navigation.say('Enter your name as reviewer first.');
      return;
    }
    const name = verdict?.verdict === 'renamed' && verdict.name !== null ? verdict.name : candidate.name;
    const id = uniqueId(name, session.labels.components);
    try {
      const result = await addComponent(slug, {
        labels: withoutEmpty(session.labels),
        target: { kind: 'new', id, name, synonyms: [], category: candidate.category },
        source: { kind: 'nodes', nodes: candidate.instances },
        notes: `Name verdict on engine ${names.engineVersion} component ${candidate.id}.`,
      });
      const base =
        verdict ?? verdictFor(candidate, names.engineVersion, 'accepted', null, reviewer.trim(), undefined);
      addBoxes(result.boxes);
      dispatch({ type: 'addFromVerdict', labels: result.labels, verdict: { ...base, addedAs: id } });
      advance();
      // After moving on, so the confirmation is what stays on screen.
      navigation.say(`${name} added to the labels with ${result.added.length} instances. Undo with ⌘Z.`);
    } catch (e) {
      navigation.say(`Not added: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [
    candidate,
    verdict,
    session.labels,
    reviewer,
    slug,
    names.engineVersion,
    addBoxes,
    dispatch,
    navigation,
    advance,
  ]);

  const run = useCallback(
    (command: NameStepCommand) => {
      switch (command) {
        case 'next': {
          show(Math.min(index + 1, candidates.length - 1));
          return;
        }
        case 'previous': {
          show(Math.max(index - 1, 0));
          return;
        }
        case 'nextInstance':
        case 'previousInstance': {
          const count = candidate?.instances.length ?? 0;
          if (count === 0) return;
          const step = command === 'nextInstance' ? 1 : -1;
          show(index, (cursor + step + count) % count);
          return;
        }
        case 'accept': {
          judge('accepted');
          return;
        }
        case 'wrongName':
          if (candidate) setDialog('rename');
          return;
        case 'notComponent': {
          judge('not-component');
          return;
        }
        case 'clear':
          if (candidate) dispatch({ type: 'clearVerdict', componentId: candidate.id });
          return;
        case 'addToLabels':
          return void addToLabels();
        case 'undo': {
          handle.undo();
          return;
        }
        case 'redo': {
          handle.redo();
          return;
        }
        case 'labels': {
          navigation.toStep('labels');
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
          return;
      }
    },
    [show, index, candidates.length, candidate, cursor, judge, dispatch, addToLabels, handle, navigation],
  );
  useShortcuts(NAME_STEP_SHORTCUTS, run, { whileTyping: WHILE_TYPING, enabled: dialog !== 'rename' });

  const outlines: Outline[] = candidate
    ? candidate.instances.flatMap((node, at) => {
        const box = handle.boxes.get(node);
        return box
          ? [{ node, rect: box.rect, tone: at === cursor ? ('cursor' as const) : ('engine' as const) }]
          : [];
      })
    : [];

  return (
    <div className="review-workspace">
      <nav className="queue" aria-label="High components to judge">
        <ProgressBar label="Name verdicts" progress={{ done: judged, total: candidates.length }} />
        {candidates.length === 0 ? (
          <p className="hint">Every High component on this page matches a label: nothing to judge.</p>
        ) : (
          <ol>
            {candidates.map((c, at) => {
              const judgedNow = isJudged(c, verdictOf.get(c.id));
              return (
                <li
                  key={c.id}
                  aria-current={at === index ? 'true' : undefined}
                  className={`${judgedNow ? 'done' : 'open'}${at === index ? ' current' : ''}`}
                  data-testid={`candidate-${c.id}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      show(at);
                    }}
                  >
                    <span className="tick" aria-label={judgedNow ? 'judged' : 'open'}>
                      {judgedNow ? '✓' : '○'}
                    </span>
                    <span className="entry-title">
                      {c.name} ×{c.instances.length}
                      {resolutionOf(c, verdictOf.get(c.id)) === 'stale' && (
                        <span className="stale"> stale</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {names.orphaned.length > 0 && (
          <p className="hint">
            {names.orphaned.length} earlier verdicts are on components engine {names.engineVersion} no longer
            reports; they are kept and no longer count.
          </p>
        )}
      </nav>
      <div className="scroller">
        <Canvas
          data={boxesPage}
          labels={session.labels}
          activeId={null}
          hovered={pointer.hovered}
          anchor={null}
          atoms={null}
          reveal={reveal}
          dimInactive
          outlines={outlines}
          onPoint={pointer.point}
          onLeave={pointer.leave}
          onClick={() => undefined}
          onArea={() => undefined}
        />
      </div>
      <aside className="sidebar">
        {candidate ? (
          <CandidateDetail
            candidate={candidate}
            verdict={verdict}
            resolution={resolutionOf(candidate, verdict)}
            engineVersion={names.engineVersion}
            onJudge={(kind) => {
              if (kind === 'renamed') setDialog('rename');
              else judge(kind);
            }}
            onAdd={() => void addToLabels()}
          />
        ) : (
          <p className="hint">Nothing to judge.</p>
        )}
      </aside>
      {dialog === 'rename' && candidate && (
        <PromptDialog
          title={`The right name for ${candidate.name}`}
          label="Right name"
          initial={verdict?.name ?? candidate.name}
          hint="A real component whose engine name is wrong. The name you give counts as accepted if a later engine uses it."
          onSubmit={(name) => {
            setDialog(null);
            judge('renamed', name);
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'help' && (
        <Help
          entries={NAME_STEP_SHORTCUTS}
          note="Judge each name as you would accept it in a design system. Verdicts are kept per engine component and go stale when the engine changes it."
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}

function CandidateDetail(props: {
  readonly candidate: HighNameCandidate;
  readonly verdict: NameVerdict | undefined;
  readonly resolution: VerdictResolution | null;
  readonly engineVersion: string;
  readonly onJudge: (kind: NameVerdictKind) => void;
  readonly onAdd: () => void;
}) {
  const { candidate, verdict, resolution } = props;
  const { evidence } = candidate;
  return (
    <section className="entry" aria-label="High component to judge" data-testid="candidate">
      <h2>
        {candidate.name} <span className="count">×{candidate.instances.length}</span>
      </h2>
      <dl className="inspector">
        <dt>Why this name</dt>
        <dd>
          {evidence.rule} ({evidence.strength}): {evidence.signal}
          {evidence.qualifier ? `; told apart by ${evidence.qualifier}` : ''}
        </dd>
        <dt>Category</dt>
        <dd>{candidate.category}</dd>
        <dt>Structure</dt>
        <dd className="mono">{candidate.descriptor}</dd>
        <dt>Confidence</dt>
        <dd>{candidate.score.toFixed(2)} (High)</dd>
        <dt>Engine</dt>
        <dd>
          {props.engineVersion} · id {candidate.id}
        </dd>
      </dl>
      <p className="decision" data-testid="verdict">
        {verdict ? describeVerdict(verdict) : 'No verdict yet'}
        {resolution === 'stale' && ' (stale: given on another version of this component; judge it again)'}
      </p>
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            props.onJudge('accepted');
          }}
        >
          <kbd>1</kbd> Real, name OK
        </button>
        <button
          type="button"
          onClick={() => {
            props.onJudge('renamed');
          }}
        >
          <kbd>2</kbd> Real, wrong name
        </button>
        <button
          type="button"
          onClick={() => {
            props.onJudge('not-component');
          }}
        >
          <kbd>3</kbd> Not a component
        </button>
        <button type="button" onClick={props.onAdd} disabled={verdict?.verdict === 'not-component'}>
          <kbd>L</kbd> Add to labels
        </button>
      </div>
    </section>
  );
}

function verdictFor(
  candidate: HighNameCandidate,
  engineVersion: string,
  kind: NameVerdictKind,
  rightName: string | null,
  reviewer: string,
  previous: NameVerdict | undefined,
): NameVerdict {
  return {
    component: { id: candidate.id, engineVersion, name: candidate.name, instances: [...candidate.instances] },
    verdict: kind,
    name: kind === 'renamed' ? rightName : null,
    // A component the reviewer already added stays added, unless they now say it is none.
    addedAs: kind === 'not-component' ? null : (previous?.addedAs ?? null),
    reviewedBy: reviewer,
  };
}

/**
 * How a verdict applies to the candidate: the server's resolution for the
 * stored verdict; a verdict given in this session was given on this very
 * component, so it applies as it says.
 */
function resolutionOf(
  candidate: HighNameCandidate,
  verdict: NameVerdict | undefined,
): VerdictResolution | null {
  if (verdict === undefined) return null;
  if (candidate.verdict !== null && JSON.stringify(candidate.verdict) === JSON.stringify(verdict)) {
    return candidate.resolution;
  }
  return verdict.verdict === 'accepted' ? 'accepted' : 'rejected';
}

const isJudged = (candidate: HighNameCandidate, verdict: NameVerdict | undefined): boolean => {
  const resolution = resolutionOf(candidate, verdict);
  return resolution === 'accepted' || resolution === 'rejected';
};

function describeVerdict(verdict: NameVerdict): string {
  const by = ` (${verdict.reviewedBy}, engine ${verdict.component.engineVersion})`;
  const added = verdict.addedAs ? `; in the labels as ${verdict.addedAs}` : '';
  switch (verdict.verdict) {
    case 'accepted':
      return `Real component, name accepted${added}${by}`;
    case 'renamed':
      return `Real component, should be ${verdict.name ?? '?'}${added}${by}`;
    case 'not-component':
      return `Not a component${by}`;
  }
}

const area = (box: NodeBox): number => box.rect[2] * box.rect[3];
