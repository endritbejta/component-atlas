import type { NodeRecord, ScanResult } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { SnapshotAssembler } from './snapshot-assembler';

const node = (id: number): NodeRecord => ({
  id,
  parent: id - 1,
  depth: id,
  tag: 'div',
  role: null,
  classes: [],
  attrs: {},
  rect: [0, 0, 10, 10],
  text: { kind: 'none', len: 0 },
  leaf: null,
  scope: [],
});

const result = (nodes: number, chunkCount: number): ScanResult => ({
  scanId: 'scan-1',
  chunkCount,
  meta: {
    snapshotVersion: 1,
    extractorVersion: '0.1.0',
    url: 'https://example.com/',
    viewport: { width: 800, height: 600 },
    devicePixelRatio: 1,
    documentSize: { width: 800, height: 600 },
    counts: { nodes, visited: nodes, styled: 0, omitted: 0, shadowRoots: 0 },
    truncated: false,
    settled: true,
    durations: { stabilise: 0, deepScan: 0, structure: 0, styles: 0, total: 0 },
  },
});

describe('SnapshotAssembler', () => {
  it('concatenates chunks in order into the snapshot', () => {
    const assembler = new SnapshotAssembler();
    assembler.addChunk(0, [node(0), node(1)]);
    assembler.addChunk(1, [node(2)]);

    const snapshot = assembler.finish(result(3, 2));

    expect(snapshot.nodes.map((n) => n.id)).toEqual([0, 1, 2]);
    expect(snapshot.meta.counts.nodes).toBe(3);
  });

  it('rejects a chunk out of sequence', () => {
    const assembler = new SnapshotAssembler();
    assembler.addChunk(0, [node(0)]);
    expect(() => {
      assembler.addChunk(2, [node(1)]);
    }).toThrow(/chunk 2 arrived, expected 1/);
  });

  it('rejects a finish that does not match what arrived', () => {
    const assembler = new SnapshotAssembler();
    assembler.addChunk(0, [node(0)]);
    expect(() => assembler.finish(result(2, 1))).toThrow(/1\/2 nodes/);
    expect(() => assembler.finish(result(1, 2))).toThrow(/1\/2 chunks/);
  });
});
