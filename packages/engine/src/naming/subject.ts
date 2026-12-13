import type { NodeRecord } from '@component-atlas/schema';
import { isLandmark } from '../candidates/rules';
import type { AtomicKind } from '../fingerprint/atomic';
import type { Candidate } from '../fingerprint/fingerprint';
import {
  DEFAULT_SETTINGS,
  FIGURE_MIN_FONT_PX,
  LOGO_MIN_ASPECT,
  TEXT_NAME_MAX_WORDS,
  TEXT_NAME_MIN_INSTANCES,
} from '../config';
import { hasVisibleBox } from '../normalise/style-facts';
import type { LogicalTree } from '../tree/logical-tree';
import { namespacePrefixes, stripNamespace } from './namespaces';
import { toPascalCase } from './identifier';
import { phraseWords } from './text-language';
import { meaningfulWords } from './words';
import {
  agreedText,
  blockLabel,
  controlLabel,
  landmarkLabel,
  type AgreedText,
  type LabelKind,
} from './text-evidence';
import { PRODUCT_CTA } from './vocabulary';

/** Page dimensions geometry rules measure against, in document px. */
export interface PageGeometry {
  readonly width: number;
  readonly height: number;
  readonly viewportHeight: number;
}

/** What the content signature rule sees of a component's representative subtree (plan §6.9 rule 4). */
export interface ContentFacts {
  readonly images: number;
  /** Images drawn round: an avatar. */
  readonly roundImages: number;
  readonly icons: number;
  /** Images and icons at least LOGO_MIN_ASPECT times wider than tall: wordmarks. */
  readonly wideGraphics: number;
  /** Nodes with text of their own. */
  readonly texts: number;
  readonly headings: number;
  /** Nodes whose text reads as a price. */
  readonly prices: number;
  /** Numbers set in display type (`FIGURE_MIN_FONT_PX`): the value of a stat card. */
  readonly figures: number;
  readonly paragraphs: number;
  readonly links: number;
  /** Buttons and links drawn as buttons. */
  readonly controls: number;
  readonly inputs: number;
  /** Controls whose text is a product call to action ("Add to cart"). */
  readonly productCtas: number;
  /** An input that searches: `type=search`, a search role, or a name or label that says so. */
  readonly searchInputs: number;
}

/**
 * Everything the naming rules read about one component: its representative
 * (the first instance of the medoid atom, the component's own example),
 * evidence pooled over every instance, and the page.
 */
export interface NamingSubject {
  readonly root: NodeRecord;
  /**
   * Normalised class tokens every member shares, the medoid atom's when the
   * component-wide set is empty, without design-system namespaces (`namespaces.ts`).
   */
  readonly classTokens: readonly string[];
  /** What the instances' `data-testid` values say (`testIdEvidence`). */
  readonly testIds: TestIdEvidence;
  readonly atomic: AtomicKind | null;
  readonly landmark: boolean;
  /** Role of the nearest landmark around most instances, or null. */
  readonly context: string | null;
  readonly instanceCount: number;
  /** Logical children of the representative. */
  readonly childCount: number;
  /** Computed on first read: only the content rule needs it, and a landmark's subtree can be large. */
  readonly content: ContentFacts;
  /**
   * The label the instances agree on (`text-evidence.ts`): a control's
   * accessible name, a landmark's label or a block's `aria-label`, with
   * which kind it is. Null for form fields and when instances disagree.
   * Computed on first read.
   */
  readonly text: (AgreedText & { readonly kind: LabelKind }) | null;
  readonly page: PageGeometry;
}

/**
 * Test ids name a component for the team's own tests, in one of two ways.
 * A value most instances carry (`product-card`) is the component's own; per
 * instance values (`footer-link-returns`, `footer-link-delivery`) name the
 * instance, and only the words every one of them shares (`footer link`) name
 * the component.
 */
export interface TestIdEvidence {
  /** Values on the wrapper chains of at least half the instances, most common first. */
  readonly shared: readonly string[];
  /** Without a shared value: the words in every instance's values, in the representative's order. */
  readonly commonWords: readonly string[];
}

export interface SubjectInput {
  /** Every member of the cluster, medoid atom's members first. */
  readonly members: readonly Candidate[];
  /** Class tokens shared by every member, and by the medoid atom's members. */
  readonly classTokens: readonly string[];
  readonly medoidClassTokens: readonly string[];
  readonly instanceCount: number;
}

/** What every subject of one analysis shares: the tree, the page and an index built once. */
export interface NamingPage {
  readonly logical: LogicalTree;
  readonly geometry: PageGeometry;
  /** For every node, the nearest landmark strictly above it, or −1. */
  readonly nearestLandmark: Int32Array;
  /** Design-system namespace prefixes of the page's class tokens (`namespaces.ts`). */
  readonly namespaces: ReadonlySet<string>;
  /** Share of instances that must show the same label for it to name them (`EngineSettings.textNameConsensus`). */
  readonly textConsensus: number;
}

/** @param classTokens every candidate's class tokens, to find the page's namespaces in */
export function namingPage(
  logical: LogicalTree,
  geometry: PageGeometry,
  classTokens: Iterable<string> = [],
  textConsensus: number = DEFAULT_SETTINGS.textNameConsensus,
): NamingPage {
  const { nodes } = logical.tree;
  const nearestLandmark = new Int32Array(nodes.length).fill(-1);
  // Pre-order: a parent's entry is final before any of its children is visited.
  for (const node of nodes) {
    const parent = nodes[node.parent];
    if (!parent) continue;
    nearestLandmark[node.id] = isLandmark(parent) ? parent.id : (nearestLandmark[parent.id] ?? -1);
  }
  return { logical, geometry, nearestLandmark, namespaces: namespacePrefixes(classTokens), textConsensus };
}

export function buildSubject(
  input: SubjectInput,
  { logical, geometry, nearestLandmark, namespaces, textConsensus }: NamingPage,
): NamingSubject {
  const [representative] = input.members;
  const root = representative ? logical.tree.nodes[representative.node] : undefined;
  if (!representative || !root) throw new RangeError('A component has no members');
  let content: ContentFacts | undefined;
  let text: NamingSubject['text'] | undefined;
  return {
    root,
    classTokens: [
      ...new Set(
        (input.classTokens.length > 0 ? input.classTokens : input.medoidClassTokens).map((token) =>
          stripNamespace(token, namespaces),
        ),
      ),
    ],
    testIds: testIdEvidence(input.members, logical),
    atomic: representative.atomic,
    landmark: representative.landmark,
    context: majorityContext(input.members, logical, nearestLandmark),
    instanceCount: input.instanceCount,
    childCount: logical.childrenOf(representative.node).length,
    get content() {
      return (content ??= contentFacts(logical, representative.node));
    },
    get text() {
      // `??=` would recompute a null answer on every read.
      if (text === undefined) text = memberText(input.members, logical, root, representative, textConsensus);
      return text;
    },
    page: geometry,
  };
}

/**
 * Controls and landmarks have labels. Blocks (cards, list items) show
 * content, which differs per instance, so only their `aria-label` is read.
 * Form fields are left out: a select's or a checkbox's label names the
 * field's value, not what the control is.
 */
function labelKind(root: NodeRecord, representative: Candidate): LabelKind | null {
  const role = root.role;
  if (role !== null && representative.landmark && LABELLED_LANDMARKS.has(role)) return 'landmark';
  if (role !== null && CONTROL_ROLES.has(role)) return 'control';
  if (role === null && (representative.atomic === 'control' || representative.atomic === 'icon-control'))
    return 'control';
  return role === null || BLOCK_ROLES.has(role) ? 'block' : null;
}

const CONTROL_ROLES: ReadonlySet<string> = new Set(['button', 'link', 'tab', 'menuitem']);
const LABELLED_LANDMARKS: ReadonlySet<string> = new Set(['navigation', 'region', 'complementary']);
const BLOCK_ROLES: ReadonlySet<string> = new Set(['article', 'listitem', 'group', 'figure', 'region']);

const READERS = { control: controlLabel, landmark: landmarkLabel, block: blockLabel } as const;

/**
 * Control and block labels count only when TEXT_NAME_MIN_INSTANCES instances
 * agree: a label shown once may be that instance's content ("Read Sonos
 * review"). A landmark's label is markup naming the region, so one instance
 * is enough.
 */
function memberText(
  members: readonly Candidate[],
  logical: LogicalTree,
  root: NodeRecord,
  representative: Candidate,
  consensus: number,
): NamingSubject['text'] {
  const kind = labelKind(root, representative);
  if (kind === null) return null;
  if (kind !== 'landmark' && members.length < TEXT_NAME_MIN_INSTANCES) return null;
  const read = READERS[kind];
  const agreed = agreedText(
    members.map((member) => read(logical, member.node)),
    consensus,
  );
  return agreed && { ...agreed, kind };
}

function testIdEvidence(members: readonly Candidate[], logical: LogicalTree): TestIdEvidence {
  const perMember = members.map((member) => chainTestIds(member, logical));
  const counts = new Map<string, number>();
  for (const values of perMember)
    for (const value of new Set(values)) counts.set(value, (counts.get(value) ?? 0) + 1);
  const shared = [...counts]
    .filter(([, count]) => count * 2 >= members.length)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([value]) => value);
  return { shared, commonWords: shared.length > 0 ? [] : wordsInEvery(perMember) };
}

/** `data-testid` values from the outermost node of a member's wrapper chain to the member. */
function chainTestIds(member: Candidate, logical: LogicalTree): string[] {
  const values: string[] = [];
  for (let id = member.outer; id <= member.node; id++) {
    const value = logical.tree.nodes[id]?.attrs['data-testid']?.trim();
    if (value) values.push(value);
  }
  return values;
}

/** The words of the first member's values that every member's values hold; none when a member has no value. */
function wordsInEvery(perMember: readonly (readonly string[])[]): string[] {
  const wordSets = perMember.map((values) => new Set(values.flatMap(meaningfulWords)));
  const [first] = perMember;
  if (!first || wordSets.some((words) => words.size === 0)) return [];
  return [
    ...new Set(first.flatMap(meaningfulWords).filter((word) => wordSets.every((words) => words.has(word)))),
  ];
}

/** The landmark role around more than half of the instances, nearest landmark per instance. */
function majorityContext(
  members: readonly Candidate[],
  logical: LogicalTree,
  nearestLandmark: Int32Array,
): string | null {
  const counts = new Map<string, number>();
  for (const member of members) {
    const role = logical.tree.nodes[nearestLandmark[member.outer] ?? -1]?.role;
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  for (const [role, count] of counts) if (count * 2 > members.length) return role;
  return null;
}

const HEADING_TAGS: ReadonlySet<string> = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const SEARCH_HINT = /search|query|^q$/i;

/** Counts over the representative's logical subtree, root included (a lone price is a price). */
export function contentFacts(logical: LogicalTree, root: number): ContentFacts {
  const facts = {
    images: 0,
    roundImages: 0,
    icons: 0,
    wideGraphics: 0,
    texts: 0,
    headings: 0,
    prices: 0,
    figures: 0,
    paragraphs: 0,
    links: 0,
    controls: 0,
    inputs: 0,
    productCtas: 0,
    searchInputs: 0,
  };
  const stack = [root];
  while (stack.length > 0) {
    const id = stack.pop() ?? root;
    const node = logical.tree.nodes[id];
    if (!node) continue;
    const children = logical.childrenOf(id);
    stack.push(...children);
    if (node.leaf === 'img' || node.tag === 'picture') {
      facts.images += 1;
      if (node.style?.borderRadius === 'pill') facts.roundImages += 1;
    } else if (node.leaf === 'svg' || (node.tag === 'i' && children.length === 0)) facts.icons += 1;
    const [, , width, height] = node.rect;
    const graphic = node.leaf === 'img' || node.leaf === 'svg' || node.tag === 'picture';
    if (graphic && height > 0 && width >= LOGO_MIN_ASPECT * height) facts.wideGraphics += 1;
    if (node.text.kind !== 'none') facts.texts += 1;
    if (HEADING_TAGS.has(node.tag) || node.role === 'heading') facts.headings += 1;
    if (node.text.kind === 'price') facts.prices += 1;
    if (node.text.kind === 'number' && (node.style?.fontSize ?? 0) >= FIGURE_MIN_FONT_PX) facts.figures += 1;
    if (node.tag === 'p' || node.text.kind === 'long') facts.paragraphs += 1;
    if (node.role === 'link') facts.links += 1;
    const control = node.role === 'button' || (node.role === 'link' && hasVisibleBox(node.style));
    if (control) facts.controls += 1;
    if ((control || node.role === 'link') && PRODUCT_CTA.test(sampleOf(node))) facts.productCtas += 1;
    if (node.leaf === 'input') {
      facts.inputs += 1;
      if (isSearchInput(node)) facts.searchInputs += 1;
    }
  }
  return facts;
}

const sampleOf = (node: NodeRecord): string => (node.text.sample ?? '').trim().toLowerCase();

const isSearchInput = (node: NodeRecord): boolean =>
  node.attrs.type === 'search' ||
  node.role === 'searchbox' ||
  SEARCH_HINT.test(node.attrs.name ?? '') ||
  SEARCH_HINT.test(node.attrs['aria-label'] ?? '');

/**
 * What a component shows, as words a colliding name can be qualified by
 * (see `collisions.ts`): a link, an image, only an icon, only text.
 */
export function nameTraits({ root, content: c }: NamingSubject): string[] {
  const traits: string[] = [];
  if (root.role === 'link') traits.push('Link');
  if (c.images > 0) traits.push('Image');
  else if (c.icons > 0 && c.texts === 0) traits.push('Icon');
  else if (c.icons === 0 && c.texts > 0) traits.push('Text');
  return traits;
}

/**
 * The agreed label as words a colliding name can be qualified by
 * (`collisions.ts`): `LearnMore`, `Related`. Null without one.
 */
export function textQualifier({ text }: NamingSubject): { words: string; phrase: string } | null {
  const phrase = text && phraseWords(text.phrase, TEXT_NAME_MAX_WORDS);
  return text && phrase ? { words: toPascalCase(phrase.words), phrase: text.phrase } : null;
}
