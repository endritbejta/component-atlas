import type { NodeRecord, PageLabels, Snapshot } from '@component-atlas/schema';

/**
 * Mechanical checks on a page's labels that the schema cannot make because
 * they need the snapshot. The schema already guarantees that ids are unique,
 * that no node is in two components and that every index is in range.
 */
export type LabelProblemKind =
  /** The node sits in a hidden menu, dialog or popover, which are never candidates. */
  | 'hidden-node'
  /** The node has no area, so nobody could have seen it on the screenshot. */
  | 'empty-box'
  /**
   * The box lies wholly above or left of the page, where visually hidden
   * (`sr-only`) and off-screen nodes are parked. Boxes past the right or
   * bottom edge are allowed: inner scroll containers and carousels hold
   * instances there.
   */
  | 'off-page'
  /** The node and a labelled ancestor have the same box: the eval counts them as one. */
  | 'same-box';

export interface LabelProblem {
  readonly kind: LabelProblemKind;
  readonly component: string;
  readonly node: number;
  readonly message: string;
}

export function checkLabels(snapshot: Snapshot, labels: PageLabels): LabelProblem[] {
  const { nodes } = snapshot;
  const ownerOf = new Map<number, string>();
  for (const component of labels.components) {
    for (const node of component.instances) ownerOf.set(node, component.id);
  }

  const problems: LabelProblem[] = [];
  for (const [id, component] of ownerOf) {
    const node = nodes[id];
    // Out-of-range ids are the schema's to report.
    if (!node) continue;
    const problem = (kind: LabelProblemKind, message: string): void => {
      problems.push({ kind, component, node: id, message });
    };
    if (node.hidden !== undefined) problem('hidden-node', `node ${id} is inside a hidden ${node.hidden}`);
    if (node.rect[2] === 0 || node.rect[3] === 0) problem('empty-box', `node ${id} has an empty box`);
    else if (beforePageOrigin(node.rect)) problem('off-page', `node ${id} lies above or left of the page`);
    const twin = labelledAncestorWithSameBox(nodes, node, ownerOf);
    if (twin !== null) {
      problem(
        'same-box',
        `node ${id} has the same box as its labelled ancestor ${twin} (${ownerOf.get(twin) ?? '?'}); label one of them`,
      );
    }
  }
  return problems.sort((a, b) => a.node - b.node || a.kind.localeCompare(b.kind));
}

function labelledAncestorWithSameBox(
  nodes: readonly NodeRecord[],
  node: NodeRecord,
  ownerOf: ReadonlyMap<number, string>,
): number | null {
  for (let ancestor = nodes[node.parent]; ancestor; ancestor = nodes[ancestor.parent]) {
    // A wrapper chain shares one box; the first ancestor with another box ends it.
    if (!sameRect(ancestor.rect, node.rect)) return null;
    if (ownerOf.has(ancestor.id)) return ancestor.id;
  }
  return null;
}

const beforePageOrigin = ([x, y, w, h]: NodeRecord['rect']): boolean => x + w <= 0 || y + h <= 0;

const sameRect = (a: NodeRecord['rect'], b: NodeRecord['rect']): boolean =>
  a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
