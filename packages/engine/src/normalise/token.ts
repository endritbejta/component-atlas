import { CONDITIONAL_ROLES_BY_TAG, IMPLICIT_ROLE_BY_TAG, type NodeRecord } from '@component-atlas/schema';

/**
 * Node token (plan §6.2): `tag|role|layout|leaf`, e.g. `div|-|flex-col|-`,
 * `img|img|-|img`, `button|button|inline-flex-row|text`. Only structure enters
 * it: text, URLs, ids, classes and attribute values never do, so two product
 * cards with different titles, images and links share every token.
 *
 * - layout is the display value with flex direction; `-` for media leaves,
 *   whose display says nothing about the component; `?` when pass 2 did not
 *   style the node (consistent across instances: copies of one component are
 *   all styled, or none are).
 * - `-` stands for a missing role or leaf.
 */
export function nodeToken(node: NodeRecord): string {
  return `${node.tag}|${node.role ?? '-'}|${layoutOf(node)}|${node.leaf ?? '-'}`;
}

function layoutOf(node: NodeRecord): string {
  if (node.leaf !== null && node.leaf !== 'text') return '-';
  return node.style?.display ?? '?';
}

/** Text kinds that describe what a component shows, worth naming in shingles and descriptors. */
const CONTENT_TEXT_KINDS: ReadonlySet<string> = new Set(['price', 'number', 'date']);

/**
 * Short readable label for shingles and structure descriptors: the tag, an
 * explicit role the tag does not imply (`div[role=button]`, `a[role=tab]`),
 * and a content kind (`span[price]`). Layout is left out; style compares it.
 */
export function nodeLabel(node: NodeRecord): string {
  let label = node.tag;
  if (node.role !== null && !impliesRole(node.tag, node.role)) label += `[role=${node.role}]`;
  if (CONTENT_TEXT_KINDS.has(node.text.kind)) label += `[${node.text.kind}]`;
  return label;
}

function impliesRole(tag: string, role: string): boolean {
  return IMPLICIT_ROLE_BY_TAG[tag] === role || (CONDITIONAL_ROLES_BY_TAG[tag]?.includes(role) ?? false);
}
