import { describe, expect, it } from 'vitest';
import {
  SNAPSHOT_VERSION,
  nodeRecordSchema,
  snapshotSchema,
  type NodeRecord,
  type Snapshot,
} from './snapshot';

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: 0,
  parent: -1,
  depth: 0,
  tag: 'html',
  role: null,
  classes: [],
  attrs: {},
  rect: [0, 0, 1440, 900],
  text: { kind: 'none', len: 0 },
  leaf: null,
  scope: [],
  ...overrides,
});

const snapshot = (nodes: NodeRecord[]): Snapshot => ({
  meta: {
    snapshotVersion: SNAPSHOT_VERSION,
    extractorVersion: '0.3.0',
    url: 'https://example.com/',
    viewport: { width: 1440, height: 900 },
    devicePixelRatio: 1,
    documentSize: { width: 1440, height: 900 },
    counts: { nodes: nodes.length, visited: nodes.length, styled: 0, omitted: 0, shadowRoots: 0 },
    truncated: false,
    settled: true,
    durations: { stabilise: 300, deepScan: 0, structure: 12.5, styles: 4, total: 316.5 },
  },
  nodes,
});

describe('snapshot format', () => {
  it('accepts a minimal snapshot', () => {
    const value = snapshot([node()]);
    expect(snapshotSchema.parse(value)).toEqual(value);
  });

  it('accepts every optional node field', () => {
    const full = node({
      id: 3,
      parent: 2,
      depth: 2,
      tag: 'dialog',
      attrs: { 'aria-label': 'Cart', 'data-testid': 'cart' },
      text: { kind: 'price', len: 6, sample: '$12.99' },
      hidden: 'dialog',
      frame: 0,
      shadowHost: 1,
      repeatsOmitted: 50,
      style: {
        display: 'flex-col',
        position: 'fixed',
        gap: [8, 8],
        padding: [16, 16, 16, 16],
        borderWidth: [0, 0, 1, 0],
        borderStyle: 'solid',
        borderRadius: '5-12',
        boxShadow: true,
        backgroundColor: 'rgb(255, 255, 255)',
        backgroundImage: 'none',
        color: 'rgb(17, 17, 17)',
        opacity: 1,
        fontFamily: 'inter',
        fontSize: 14,
        fontWeight: 400,
        lineHeight: 1.4,
        textTransform: 'none',
        textAlign: 'start',
        cursor: 'default',
        width: 'intrinsic',
        aspect: 1,
      },
    });
    expect(nodeRecordSchema.parse(full)).toEqual(full);
  });

  it('rejects attributes outside the kept set', () => {
    const extra = { ...node(), attrs: { href: '/a', onclick: 'steal()' } };
    expect(nodeRecordSchema.safeParse(extra).success).toBe(false);
  });

  it('rejects text samples longer than 40 characters', () => {
    const long = node({ text: { kind: 'long', len: 41, sample: 'x'.repeat(41) } });
    expect(nodeRecordSchema.safeParse(long).success).toBe(false);
  });

  it('rejects a format version it cannot read', () => {
    const value = snapshot([node()]);
    const future = { ...value, meta: { ...value.meta, snapshotVersion: SNAPSHOT_VERSION + 1 } };
    expect(snapshotSchema.safeParse(future).success).toBe(false);
  });

  it('reads version 1 snapshots, which only lack the text attributes', () => {
    const value = snapshot([node()]);
    const frozen = { ...value, meta: { ...value.meta, snapshotVersion: 1 } };
    expect(snapshotSchema.safeParse(frozen).success).toBe(true);
  });

  it('keeps alt and title', () => {
    expect(nodeRecordSchema.safeParse(node({ attrs: { alt: 'Cart', title: 'Open cart' } })).success).toBe(
      true,
    );
  });

  it('rejects fractional rects, so captures stay byte-stable', () => {
    expect(nodeRecordSchema.safeParse(node({ rect: [0, 0.5, 10, 10] })).success).toBe(false);
  });
});
