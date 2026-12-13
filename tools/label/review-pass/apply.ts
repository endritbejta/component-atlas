import type { NameVerdict, PageLabels, ReviewItem } from '@component-atlas/schema';
import { uniqueId, withoutEmpty, type Reviewer } from '../shared/labels-reducer';
import type { AddTarget, HighNameCandidate, NodeSource } from '../shared/protocol';
import { reviewReducer, type ReviewAction, type ReviewSession } from '../shared/review-session';
import { verdictFor } from '../shared/verdicts';
import type { ReviewApi } from './api';
import type { LabelEdit, ReviewPlan, VerdictPlan } from './plan';

/** A plan that does not fit the page as the server has it: nothing of the page is saved. */
export class ReviewPlanError extends Error {
  override readonly name = 'ReviewPlanError';
}

/** One change a review made to the draft, as the report and the page notes list it. */
export interface AppliedChange {
  readonly change: string;
  readonly reason: string;
}

export interface LabelPassResult {
  readonly slug: string;
  readonly changes: readonly AppliedChange[];
  readonly items: { readonly kept: number; readonly changed: number };
  readonly components: number;
  readonly written: readonly string[];
}

export interface NamePassResult {
  readonly slug: string;
  readonly engineVersion: string;
  readonly counts: Readonly<Record<VerdictPlan['verdict'], number>>;
  readonly added: readonly string[];
  readonly written: readonly string[];
}

/**
 * Step 1 of a page's review, as the app's label step does it: every edit,
 * a decision on every review item, every component confirmed, the page
 * marked reviewed. Applied to the page as the server serves it and saved in
 * one request, which the server validates in full; a plan that does not fit
 * (an unknown component, an edit that changes nothing, an item left open)
 * is refused before anything is saved.
 * @throws ReviewPlanError when the plan does not fit the page
 * @throws ReviewApiError when the server refuses a step
 */
export async function applyLabelPlan(api: ReviewApi, plan: ReviewPlan): Promise<LabelPassResult> {
  const data = await api.open(plan.page);
  if (data.page.labels.status === 'reviewed') {
    throw new ReviewPlanError(
      `${plan.page} is reviewed already (by ${data.page.labels.reviewedBy ?? '?'}); its label pass runs once`,
    );
  }
  assertItemsDecided(plan, data.items);

  let session: ReviewSession = { labels: data.page.labels, review: data.review, verdicts: data.verdicts };
  const changes: AppliedChange[] = [];
  for (const [index, edit] of plan.labels.edits.entries()) {
    session = await applyEdit(api, plan, session, edit, index);
    changes.push({ change: describeEdit(edit), reason: edit.reason });
  }

  const decisions = Object.entries(plan.labels.items);
  const actions: ReviewAction[] = [
    ...decisions.map(([itemId, { outcome, note }]): ReviewAction => ({
      type: 'decideItem',
      itemId,
      outcome,
      note,
    })),
    ...session.labels.components.map((c): ReviewAction => ({ type: 'check', componentId: c.id })),
  ];
  if (changes.length > 0) {
    actions.push({
      type: 'label',
      action: { type: 'setNotes', notes: withReviewNotes(session.labels, plan.reviewer, changes) },
    });
  }
  actions.push({ type: 'markReviewed', reviewer: plan.reviewer });
  session = actions.reduce(reviewReducer, session);

  const { written } = await api.save(plan.page, {
    labels: withoutEmpty(session.labels),
    review: session.review,
    verdicts: session.verdicts,
  });
  return {
    slug: plan.page,
    changes,
    items: {
      kept: decisions.filter(([, d]) => d.outcome === 'kept').length,
      changed: decisions.filter(([, d]) => d.outcome === 'changed').length,
    },
    components: session.labels.components.length,
    written,
  };
}

/**
 * Step 2, as the app's name step does it: a verdict on every unmatched High
 * component the server lists, additions included. Rerunnable: a component a
 * verdict already added to the labels matches a label now, so it is not added
 * again; only its note follows the plan, so a corrected reason still lands.
 * @throws ReviewPlanError when the plan's verdicts do not cover exactly the listed components
 * @throws ReviewApiError when the server refuses a step (the labels are still a draft, say)
 */
export async function applyVerdictPlan(api: ReviewApi, plan: ReviewPlan): Promise<NamePassResult> {
  const names = plan.names;
  if (names === undefined) throw new ReviewPlanError(`the plan for ${plan.page} has no name verdicts yet`);
  const [data, listed] = await Promise.all([api.open(plan.page), api.names(plan.page)]);
  if (listed.engineVersion !== names.engineVersion) {
    throw new ReviewPlanError(
      `${plan.page}: the verdicts were written for engine ${names.engineVersion}, the server runs ${listed.engineVersion}`,
    );
  }
  let session: ReviewSession = { labels: data.page.labels, review: data.review, verdicts: data.verdicts };
  const candidates = new Map(listed.components.map((candidate) => [candidate.id, candidate]));
  const planned = new Set(names.verdicts.map((verdict) => verdict.component));
  const unjudged = listed.components.filter((candidate) => !planned.has(candidate.id));
  if (unjudged.length > 0) {
    throw new ReviewPlanError(
      `${plan.page}: no verdict for ${unjudged.map((c) => `${c.name} (${c.id})`).join(', ')}`,
    );
  }

  const added: string[] = [];
  for (const planVerdict of names.verdicts) {
    const candidate = candidates.get(planVerdict.component);
    if (candidate === undefined) {
      const added = addedVerdict(session, planVerdict.component);
      if (added !== undefined) {
        session = reviewReducer(session, { type: 'verdict', verdict: withNote(added, planVerdict.note) });
        continue;
      }
      throw new ReviewPlanError(
        `${plan.page}: the server lists no unmatched High component ${planVerdict.component}`,
      );
    }
    if (candidate.name !== planVerdict.engineName) {
      throw new ReviewPlanError(
        `${plan.page}: component ${candidate.id} is named ${candidate.name} now, the verdict judged ${planVerdict.engineName}`,
      );
    }
    const verdict = verdictFor({
      candidate,
      engineVersion: listed.engineVersion,
      kind: planVerdict.verdict,
      rightName: planVerdict.name ?? null,
      reviewer: plan.reviewer,
      previous: session.verdicts.find((v) => v.component.id === candidate.id),
      note: planVerdict.note,
    });
    if (planVerdict.add === undefined) {
      session = reviewReducer(session, { type: 'verdict', verdict });
      continue;
    }
    const addition = await addForVerdict(api, plan, session, candidate, planVerdict, listed.engineVersion);
    session = reviewReducer(session, {
      type: 'addFromVerdict',
      labels: addition.labels,
      verdict: { ...verdict, addedAs: addition.id },
    });
    added.push(addition.id);
  }

  const { written } = await api.save(plan.page, {
    labels: withoutEmpty(session.labels),
    review: session.review,
    verdicts: session.verdicts,
  });
  const count = (kind: VerdictPlan['verdict']) => names.verdicts.filter((v) => v.verdict === kind).length;
  return {
    slug: plan.page,
    engineVersion: listed.engineVersion,
    counts: {
      accepted: count('accepted'),
      renamed: count('renamed'),
      'not-component': count('not-component'),
    },
    added,
    written,
  };
}

function assertItemsDecided(plan: ReviewPlan, items: readonly ReviewItem[]): void {
  const known = new Set(items.map((item) => item.id));
  const unknown = Object.keys(plan.labels.items).filter((id) => !known.has(id));
  if (unknown.length > 0) throw new ReviewPlanError(`${plan.page}: no review item ${unknown.join(', ')}`);
  const open = items.filter((item) => !(item.id in plan.labels.items)).map((item) => item.id);
  if (open.length > 0) throw new ReviewPlanError(`${plan.page}: no decision on item ${open.join(', ')}`);
}

async function applyEdit(
  api: ReviewApi,
  plan: ReviewPlan,
  session: ReviewSession,
  edit: LabelEdit,
  index: number,
): Promise<ReviewSession> {
  const where = `${plan.page}, edit ${index + 1} (${edit.op})`;
  const require = (id: string) => {
    const component = session.labels.components.find((c) => c.id === id);
    if (!component) throw new ReviewPlanError(`${where}: no component ${id}`);
    return component;
  };
  const reduce = (action: ReviewAction): ReviewSession => {
    const next = reviewReducer(session, action);
    // An edit that changes nothing is a plan written against other labels; applying it silently would hide that.
    if (JSON.stringify(next.labels) === JSON.stringify(session.labels)) {
      throw new ReviewPlanError(`${where}: changes nothing`);
    }
    return next;
  };

  switch (edit.op) {
    case 'rename':
      require(edit.component);
      return reduce({ type: 'label', action: { type: 'rename', id: edit.component, name: edit.name } });
    case 'synonyms':
      require(edit.component);
      return reduce({
        type: 'label',
        action: { type: 'setSynonyms', id: edit.component, synonyms: edit.synonyms },
      });
    case 'category':
      require(edit.component);
      return reduce({
        type: 'label',
        action: { type: 'setCategory', id: edit.component, category: edit.category },
      });
    case 'merge':
      require(edit.component);
      require(edit.into);
      return reduce({ type: 'merge', from: edit.component, into: edit.into });
    case 'split': {
      const source = require(edit.component);
      const stray = edit.nodes.filter((node) => !source.instances.includes(node));
      if (stray.length > 0)
        throw new ReviewPlanError(`${where}: ${stray.join(', ')} not in ${edit.component}`);
      return reduce({ type: 'split', from: edit.component, nodes: edit.nodes, name: edit.name });
    }
    case 'remove': {
      const labelled = new Set(session.labels.components.flatMap((c) => c.instances));
      const stray = edit.nodes.filter((node) => !labelled.has(node));
      if (stray.length > 0) throw new ReviewPlanError(`${where}: ${stray.join(', ')} not labelled`);
      return reduce({ type: 'label', action: { type: 'unassign', nodes: edit.nodes } });
    }
    case 'delete':
      require(edit.component);
      return reduce({ type: 'label', action: { type: 'delete', id: edit.component } });
    case 'add':
      return added(api, plan, session, {
        target: {
          kind: 'new',
          id: edit.id,
          name: edit.name,
          synonyms: edit.synonyms,
          category: edit.category,
        },
        source: edit.source,
        reason: edit.reason,
      });
    case 'extend':
      require(edit.component);
      return added(api, plan, session, {
        target: { kind: 'extend', id: edit.component },
        source: edit.source,
        reason: edit.reason,
      });
  }
}

/** An addition goes through the server's `add-component` rules, as the app's `N` does. */
async function added(
  api: ReviewApi,
  plan: ReviewPlan,
  session: ReviewSession,
  request: { readonly target: AddTarget; readonly source: NodeSource; readonly reason: string },
): Promise<ReviewSession> {
  const result = await api.addComponent(plan.page, {
    labels: withoutEmpty(session.labels),
    target: request.target,
    source: request.source,
    notes: `${signature(plan.reviewer)}: ${request.reason}`,
  });
  return reviewReducer(session, { type: 'replaceLabels', labels: result.labels });
}

async function addForVerdict(
  api: ReviewApi,
  plan: ReviewPlan,
  session: ReviewSession,
  candidate: HighNameCandidate,
  verdict: VerdictPlan,
  engineVersion: string,
): Promise<{ readonly id: string; readonly labels: PageLabels }> {
  const name = verdict.name ?? candidate.name;
  const id = uniqueId(name, session.labels.components);
  const why = verdict.note === undefined ? '' : ` ${verdict.note}`;
  const result = await api.addComponent(plan.page, {
    labels: withoutEmpty(session.labels),
    target: {
      kind: 'new',
      id,
      name,
      synonyms: verdict.add?.synonyms ?? [],
      category: verdict.add?.category ?? 'other',
    },
    source: { kind: 'nodes', nodes: candidate.instances },
    notes: `${signature(plan.reviewer)}: name verdict on engine ${engineVersion} component ${candidate.id}.${why}`,
  });
  return { id, labels: result.labels };
}

/** The verdict, on a re-run, whose component the first run added: it matches its label now. */
function addedVerdict(session: ReviewSession, componentId: string): NameVerdict | undefined {
  const verdict = session.verdicts.find((v) => v.component.id === componentId);
  const addedAs = verdict?.addedAs ?? null;
  return addedAs !== null && session.labels.components.some((c) => c.id === addedAs) ? verdict : undefined;
}

/** The verdict with the plan's note in place of its own; no note means none, as for a fresh verdict. */
function withNote(verdict: NameVerdict, note: string | undefined): NameVerdict {
  const trimmed = note?.trim();
  if (trimmed) return { ...verdict, note: trimmed };
  const next = { ...verdict };
  delete next.note;
  return next;
}

const signature = (reviewer: Reviewer): string =>
  reviewer.kind === 'ai' ? `AI review (${reviewer.name})` : `Review (${reviewer.name})`;

/** The page notes keep the draft's text and gain the review's changes with their reasons, for the next reviewer. */
function withReviewNotes(labels: PageLabels, reviewer: Reviewer, changes: readonly AppliedChange[]): string {
  const lines = changes.map(({ change, reason }) => `- ${change}: ${reason}`);
  const section = `${signature(reviewer)} changed the draft:\n${lines.join('\n')}`;
  return labels.notes === '' ? section : `${labels.notes}\n\n${section}`;
}

function describeEdit(edit: LabelEdit): string {
  switch (edit.op) {
    case 'rename':
      return `renamed ${edit.component} to ${edit.name}`;
    case 'synonyms':
      return `${edit.component} accepts ${edit.synonyms.join(', ') || 'no synonyms'}`;
    case 'category':
      return `${edit.component} is ${edit.category}`;
    case 'merge':
      return `merged ${edit.component} into ${edit.into}`;
    case 'split':
      return `split ${edit.nodes.length} instances of ${edit.component} into ${edit.name}`;
    case 'add':
      return `added ${edit.name} (${describeSource(edit.source)})`;
    case 'extend':
      return `added instances to ${edit.component} (${describeSource(edit.source)})`;
    case 'remove':
      return `took ${edit.nodes.length === 1 ? 'node' : 'nodes'} ${edit.nodes.join(', ')} out of the labels`;
    case 'delete':
      return `deleted ${edit.component}`;
  }
}

const describeSource = (source: NodeSource): string =>
  source.kind === 'selector' ? source.selector : `nodes ${source.nodes.join(', ')}`;
