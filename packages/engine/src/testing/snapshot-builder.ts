/**
 * Test-only: builds snapshot nodes from a nested spec, so engine tests read
 * like markup instead of flat records with hand-numbered ids. Not exported
 * from the package index.
 */
import {
  SNAPSHOT_VERSION,
  type HiddenKind,
  type LeafKind,
  type NodeRecord,
  type Snapshot,
  type StyleVector,
  type TextSummary,
} from '@component-atlas/schema';

export interface ElementSpec {
  readonly tag: string;
  readonly role?: string | null;
  readonly classes?: readonly string[];
  readonly attrs?: NodeRecord['attrs'];
  /** Defaults to a rect unique to the node's id, so no node is accidentally a wrapper of its child. */
  readonly rect?: NodeRecord['rect'];
  /** A string is short text; pass a summary for other kinds. */
  readonly text?: string | TextSummary | undefined;
  /** Defaults to `text` for a childless node with text, `img` for <img>, else null. */
  readonly leaf?: LeafKind | null;
  /** Overrides on PLAIN_STYLE; `null` means pass 2 did not style the node. */
  readonly style?: Partial<StyleVector> | null;
  readonly scope?: readonly string[];
  readonly hidden?: HiddenKind;
  readonly repeatsOmitted?: number;
  readonly children?: readonly ElementSpec[];
}

/** A block with no box styling. */
export const PLAIN_STYLE: StyleVector = {
  display: 'block',
  position: 'static',
  gap: [0, 0],
  padding: [0, 0, 0, 0],
  borderWidth: [0, 0, 0, 0],
  borderStyle: 'none',
  borderRadius: '0',
  boxShadow: false,
  backgroundColor: 'rgba(0, 0, 0, 0)',
  backgroundImage: 'none',
  color: 'rgb(17, 17, 17)',
  opacity: 1,
  fontFamily: 'inter',
  fontSize: 16,
  fontWeight: 400,
  lineHeight: 1.5,
  textTransform: 'none',
  textAlign: 'start',
  cursor: 'default',
  width: 'fill',
  aspect: 0,
};

/** `el('li', { role: 'listitem' }, el('a', { role: 'link', text: 'Home' }))`. */
export function el(
  tag: string,
  props: Omit<ElementSpec, 'tag' | 'children'> = {},
  ...children: ElementSpec[]
): ElementSpec {
  return { tag, ...props, children };
}

/** `count` structurally identical copies. */
export const times = (count: number, spec: ElementSpec): ElementSpec[] =>
  Array.from({ length: count }, () => spec);

const summary = (text: string | TextSummary | undefined): TextSummary => {
  if (text === undefined) return { kind: 'none', len: 0 };
  if (typeof text !== 'string') return text;
  return text.length === 0
    ? { kind: 'none', len: 0 }
    : { kind: 'short', len: text.length, sample: text.slice(0, 40) };
};

/** Pre-ordered node records, ids assigned in document order as the extractor does. */
export function buildNodes(root: ElementSpec): NodeRecord[] {
  const nodes: NodeRecord[] = [];
  const visit = (spec: ElementSpec, parent: number, depth: number) => {
    const id = nodes.length;
    const text = summary(spec.text);
    const children = spec.children ?? [];
    const leaf =
      spec.leaf !== undefined
        ? spec.leaf
        : spec.tag === 'img'
          ? 'img'
          : children.length === 0 && text.kind !== 'none'
            ? 'text'
            : null;
    const node: NodeRecord = {
      id,
      parent,
      depth,
      tag: spec.tag,
      role: spec.role ?? null,
      classes: [...(spec.classes ?? [])],
      attrs: { ...spec.attrs },
      rect: spec.rect ?? [0, id * 10, 200, 50],
      text,
      leaf,
      scope: [...(spec.scope ?? [])],
    };
    if (spec.style !== null) node.style = { ...PLAIN_STYLE, ...spec.style };
    if (spec.hidden) node.hidden = spec.hidden;
    if (spec.repeatsOmitted) node.repeatsOmitted = spec.repeatsOmitted;
    nodes.push(node);
    for (const child of children) visit(child, id, depth + 1);
  };
  visit(root, -1, 0);
  return nodes;
}

export function buildSnapshot(root: ElementSpec): Snapshot {
  const nodes = buildNodes(root);
  return {
    meta: {
      snapshotVersion: SNAPSHOT_VERSION,
      extractorVersion: 'test',
      url: 'https://example.test/',
      viewport: { width: 1440, height: 900 },
      devicePixelRatio: 1,
      documentSize: { width: 1440, height: 900 },
      counts: {
        nodes: nodes.length,
        visited: nodes.length,
        styled: nodes.filter((n) => n.style).length,
        omitted: 0,
        shadowRoots: 0,
      },
      truncated: false,
      settled: true,
      durations: { stabilise: 0, deepScan: 0, structure: 0, styles: 0, total: 0 },
    },
    nodes,
  };
}
