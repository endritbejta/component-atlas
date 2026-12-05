import type { NodeRecord } from '@component-atlas/schema';
import { compareStrings } from '../atoms/exact-atoms';
import type { LogicalTree } from '../tree/logical-tree';
import { normalisePhrase } from './text-language';

/** Where an instance's label was read: the "why this name" line says which. */
export type TextSource = 'aria-label' | 'text' | 'title' | 'icon label' | 'heading';

/** One instance's label, normalised (`normalisePhrase`). */
export interface InstanceLabel {
  readonly phrase: string;
  readonly source: TextSource;
}

/** A label most instances share: the component's own words, not any one instance's content. */
export interface AgreedText {
  readonly phrase: string;
  readonly source: TextSource;
  /** Instances showing this phrase, and instances read. */
  readonly agreeing: number;
  readonly instances: number;
}

/**
 * The kind of component whose label is read: a control says what it does,
 * a landmark what it holds, and a block (a card, a list item) is read only
 * for the `aria-label` its author gave it.
 */
export type LabelKind = 'control' | 'landmark' | 'block';

const HEADING_TAGS: ReadonlySet<string> = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/**
 * A control's accessible name, in the order a screen reader settles it:
 * `aria-label` on its wrapper chain, its visible text, its `title`, then the
 * label of the graphic it shows (an icon's `aria-label`, an image's `alt`).
 * Only short text is read: a price, a count, a date or a sentence inside a
 * control is that instance's content, and a control whose text includes one
 * has no visible-text label.
 */
export function controlLabel(logical: LogicalTree, node: number): InstanceLabel | null {
  const chain = chainOf(logical, node);
  const ariaLabel = firstAttr(chain, 'aria-label');
  if (ariaLabel) return labelOf(ariaLabel, 'aria-label');
  const text = visibleText(logical, node);
  if (text) return labelOf(text, 'text');
  const title = firstAttr(chain, 'title');
  if (title) return labelOf(title, 'title');
  const graphic = graphicLabel(logical, node);
  return graphic ? labelOf(graphic, 'icon label') : null;
}

/** A block's label: only an `aria-label` on its wrapper chain, never what it shows. */
export function blockLabel(logical: LogicalTree, node: number): InstanceLabel | null {
  const ariaLabel = firstAttr(chainOf(logical, node), 'aria-label');
  return ariaLabel ? labelOf(ariaLabel, 'aria-label') : null;
}

/**
 * A landmark's label: `aria-label` on its wrapper chain, else the text of
 * its heading ("On this page"). Markup the author wrote to name the region,
 * not what the region shows. Only a sole heading titles the landmark: in a
 * docs sidebar, the first of many headings titles its first section.
 */
export function landmarkLabel(logical: LogicalTree, node: number): InstanceLabel | null {
  const ariaLabel = firstAttr(chainOf(logical, node), 'aria-label');
  if (ariaLabel) return labelOf(ariaLabel, 'aria-label');
  const heading = soleHeading(logical, node);
  if (heading === null) return null;
  const text = visibleText(logical, heading);
  return text ? labelOf(text, 'heading') : null;
}

/**
 * The phrase the most instances show, when at least `consensus` of them
 * show it; ties go to the alphabetically first phrase, so the result does
 * not depend on instance order. Null when no phrase reaches the share.
 */
export function agreedText(labels: readonly (InstanceLabel | null)[], consensus: number): AgreedText | null {
  if (labels.length === 0) return null;
  const counts = new Map<string, { count: number; source: TextSource }>();
  for (const label of labels) {
    if (!label) continue;
    const entry = counts.get(label.phrase);
    if (entry) entry.count += 1;
    else counts.set(label.phrase, { count: 1, source: label.source });
  }
  const [best] = [...counts].sort((a, b) => b[1].count - a[1].count || compareStrings(a[0], b[0]));
  if (!best || best[1].count < consensus * labels.length) return null;
  return { phrase: best[0], source: best[1].source, agreeing: best[1].count, instances: labels.length };
}

function labelOf(text: string, source: TextSource): InstanceLabel | null {
  const phrase = normalisePhrase(text);
  return phrase.length > 0 ? { phrase, source } : null;
}

/** The node's wrapper chain, outermost first: a label on a wrapper labels the box. */
function chainOf(logical: LogicalTree, node: number): NodeRecord[] {
  const chain: NodeRecord[] = [];
  for (let id = logical.outerOf[node] ?? node; id <= node; id++) {
    const record = logical.tree.nodes[id];
    if (record) chain.push(record);
  }
  return chain;
}

function firstAttr(chain: readonly NodeRecord[], name: 'aria-label' | 'title'): string | undefined {
  for (const record of chain) {
    const value = record.attrs[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

/**
 * The subtree's short text runs joined in document order, or null when it
 * has none or any run is not a short label (a price, a number, a date, a
 * sentence, or a sample cut short).
 */
function visibleText(logical: LogicalTree, root: number): string | null {
  const runs: string[] = [];
  for (const record of subtree(logical, root)) {
    const { text } = record;
    if (text.kind === 'none') continue;
    if (text.kind !== 'short' || text.sample === undefined || text.sample.length < text.len) return null;
    runs.push(text.sample);
  }
  return runs.length > 0 ? runs.join(' ') : null;
}

/** The label of the first graphic in the subtree that has one. */
function graphicLabel(logical: LogicalTree, root: number): string | null {
  for (const record of subtree(logical, root)) {
    if (record.id === root) continue;
    const label = record.attrs['aria-label'] ?? record.attrs.alt ?? record.attrs.title;
    if (label?.trim()) return label;
  }
  return null;
}

function soleHeading(logical: LogicalTree, root: number): number | null {
  let heading: number | null = null;
  for (const record of subtree(logical, root)) {
    if (record.id === root || !(HEADING_TAGS.has(record.tag) || record.role === 'heading')) continue;
    if (heading !== null) return null;
    heading = record.id;
  }
  return heading;
}

/** The logical subtree in document order, root first. */
function* subtree(logical: LogicalTree, root: number): Generator<NodeRecord> {
  const stack = [root];
  while (stack.length > 0) {
    const id = stack.pop() ?? root;
    const record = logical.tree.nodes[id];
    if (record) yield record;
    const children = logical.childrenOf(id);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i] ?? root);
  }
}
