import {
  analyzeSnapshot,
  buildLogicalTree,
  buildSnapshotTree,
  computeShapeHashes,
  describeStructure,
  resolveSettings,
  selectCandidates,
} from '@component-atlas/engine';
import type { EvalCorpusPage, PageLabels, Snapshot } from '@component-atlas/schema';
import type { AtomOverlay, NodeBox, PageData } from '../shared/protocol';

export interface PageSource {
  readonly slug: string;
  readonly snapshot: Snapshot;
  readonly screenshot: { readonly width: number; readonly height: number };
  readonly corpusEntry: EvalCorpusPage | undefined;
  readonly labels: PageLabels;
  readonly saved: boolean;
}

/**
 * The boxes a labeller can point at: the engine's candidates (its selection
 * rules, not its grouping) plus any labelled node the rules reject, so a
 * label is never invisible. Grouping stays hidden; see `atomOverlay`.
 */
export function buildPageData(source: PageSource): PageData {
  const { snapshot, labels } = source;
  const settings = resolveSettings();
  const logical = buildLogicalTree(buildSnapshotTree(snapshot.nodes), settings.wrapperRectTolerancePx);
  const hashes = computeShapeHashes(logical, settings.shapeHashDepth);
  const candidates = new Set(selectCandidates(logical, settings).candidates);

  const labelled = labels.components.flatMap((component) => component.instances);
  const ids = new Set([...candidates, ...labelled]);
  const boxes: NodeBox[] = [];
  for (const id of ids) {
    const node = snapshot.nodes[id];
    if (!node) continue;
    // A label on an outer wrapper is described by the node the wrapper collapses into.
    const logicalId = logical.logicalOf[id] ?? id;
    boxes.push({
      node: id,
      rect: node.rect,
      tag: node.tag,
      classes: node.classes,
      descriptor: describeStructure(logical, hashes, logicalId),
      text: node.text.sample ?? null,
      candidate: candidates.has(id),
    });
  }
  boxes.sort((a, b) => area(b) - area(a) || a.node - b.node);

  return {
    slug: source.slug,
    url: snapshot.meta.url,
    split: source.corpusEntry?.split ?? null,
    documentSize: snapshot.meta.documentSize,
    screenshot: source.screenshot,
    boxes,
    labels,
    saved: source.saved,
  };
}

const area = (box: NodeBox): number => box.rect[2] * box.rect[3];

/** The current engine's exact atoms, for the comparison overlay. */
export function atomOverlay(snapshot: Snapshot): AtomOverlay {
  return {
    atoms: analyzeSnapshot(snapshot).atoms.map((atom) => ({
      id: atom.id,
      descriptor: atom.descriptor,
      instances: atom.instances,
    })),
  };
}
