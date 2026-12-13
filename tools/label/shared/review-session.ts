import type { ItemOutcome, NameVerdict, PageLabels, PageReview } from '@component-atlas/schema';
import { labelsReducer, renamedId, uniqueId, type LabelsAction, type Reviewer } from './labels-reducer';

/**
 * Everything a review of one page changes, edited as one value so a single
 * undo stack covers labels, review progress and name verdicts alike. Pure:
 * the app autosaves the result, and the server validates it again in full.
 */
export interface ReviewSession {
  readonly labels: PageLabels;
  readonly review: PageReview;
  readonly verdicts: readonly NameVerdict[];
}

export type ReviewAction =
  /** Any label edit the editor makes; checked components follow a rename. */
  | { readonly type: 'label'; readonly action: LabelsAction }
  /** Labels computed by the server's `add-component` rules (an addition the reviewer asked for). */
  | { readonly type: 'replaceLabels'; readonly labels: PageLabels }
  /** The reviewer confirms a component as it now is. */
  | { readonly type: 'check'; readonly componentId: string }
  | { readonly type: 'uncheck'; readonly componentId: string }
  | {
      readonly type: 'decideItem';
      readonly itemId: string;
      readonly outcome: ItemOutcome;
      readonly note: string;
    }
  | { readonly type: 'reopenItem'; readonly itemId: string }
  /** Moves every instance of `from` into `into` and drops `from`. */
  | { readonly type: 'merge'; readonly from: string; readonly into: string }
  /** Moves `nodes` out of `from` into a new component called `name`. */
  | {
      readonly type: 'split';
      readonly from: string;
      readonly nodes: readonly number[];
      readonly name: string;
    }
  | { readonly type: 'markReviewed'; readonly reviewer: Reviewer }
  /** Sets the verdict on one engine component; refused while the labels are a draft. */
  | { readonly type: 'verdict'; readonly verdict: NameVerdict }
  | { readonly type: 'clearVerdict'; readonly componentId: string }
  /** Adds a component for a verdict (labels from the server) and records it on the verdict, as one step. */
  | { readonly type: 'addFromVerdict'; readonly labels: PageLabels; readonly verdict: NameVerdict };

export function reviewReducer(session: ReviewSession, action: ReviewAction): ReviewSession {
  switch (action.type) {
    case 'label':
      return applyLabels(session, action.action);
    case 'replaceLabels':
      return { ...session, labels: action.labels };
    case 'check':
      if (session.review.checked.includes(action.componentId)) return session;
      return withChecked(session, [...session.review.checked, action.componentId]);
    case 'uncheck':
      if (!session.review.checked.includes(action.componentId)) return session;
      return withChecked(
        session,
        session.review.checked.filter((id) => id !== action.componentId),
      );
    case 'decideItem':
      return withItems(session, {
        ...session.review.items,
        [action.itemId]: { outcome: action.outcome, note: action.note.trim() },
      });
    case 'reopenItem': {
      if (!(action.itemId in session.review.items)) return session;
      return withItems(
        session,
        Object.fromEntries(Object.entries(session.review.items).filter(([id]) => id !== action.itemId)),
      );
    }
    case 'merge':
      return merge(session, action.from, action.into);
    case 'split':
      return split(session, action.from, action.nodes, action.name);
    case 'markReviewed':
      return applyLabels(session, { type: 'markReviewed', reviewer: action.reviewer });
    case 'verdict':
      if (session.labels.status !== 'reviewed') return session;
      return { ...session, verdicts: upsertVerdict(session.verdicts, action.verdict) };
    case 'clearVerdict': {
      const verdicts = session.verdicts.filter((verdict) => verdict.component.id !== action.componentId);
      return verdicts.length === session.verdicts.length ? session : { ...session, verdicts };
    }
    case 'addFromVerdict':
      if (session.labels.status !== 'reviewed') return session;
      return { ...session, labels: action.labels, verdicts: upsertVerdict(session.verdicts, action.verdict) };
  }
}

function applyLabels(session: ReviewSession, action: LabelsAction): ReviewSession {
  const labels = labelsReducer(session.labels, action);
  if (labels === session.labels) return session;
  // A rename re-derives the id; the reviewer's confirmation stays with the component.
  const renamed =
    action.type === 'rename'
      ? { from: action.id, to: renamedId(session.labels, action.id, action.name) }
      : null;
  const ids = new Set(labels.components.map((component) => component.id));
  const checked = session.review.checked
    .map((id) => (renamed !== null && id === renamed.from ? renamed.to : id))
    .filter((id) => ids.has(id));
  return { ...withChecked(session, checked), labels };
}

function merge(session: ReviewSession, from: string, into: string): ReviewSession {
  const source = session.labels.components.find((component) => component.id === from);
  if (!source || from === into || !session.labels.components.some((c) => c.id === into)) return session;
  const moved = applyLabels(session, { type: 'assign', id: into, nodes: source.instances });
  return applyLabels(moved, { type: 'delete', id: from });
}

function split(session: ReviewSession, from: string, nodes: readonly number[], name: string): ReviewSession {
  const source = session.labels.components.find((component) => component.id === from);
  const moving = nodes.filter((node) => source?.instances.includes(node));
  if (!source || moving.length === 0 || name.trim() === '') return session;
  const id = uniqueId(name.trim(), session.labels.components);
  const created = applyLabels(session, { type: 'create', name, category: source.category });
  return applyLabels(created, { type: 'assign', id, nodes: moving });
}

const withChecked = (session: ReviewSession, checked: readonly string[]): ReviewSession => ({
  ...session,
  review: { ...session.review, checked: [...new Set(checked)].sort() },
});

const withItems = (session: ReviewSession, items: PageReview['items']): ReviewSession => ({
  ...session,
  review: { ...session.review, items },
});

const upsertVerdict = (verdicts: readonly NameVerdict[], verdict: NameVerdict): NameVerdict[] => [
  ...verdicts.filter((existing) => existing.component.id !== verdict.component.id),
  verdict,
];
