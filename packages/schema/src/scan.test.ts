import { describe, expect, expectTypeOf, it } from 'vitest';
import { SCAN_CHUNK_NODES, scanOperation, type ScanErrorCode, type ScanRequest } from './scan';
import type { NodeRecord } from './snapshot';

const node: NodeRecord = {
  id: 0,
  parent: -1,
  depth: 0,
  tag: 'html',
  role: null,
  classes: [],
  attrs: {},
  rect: [0, 0, 800, 600],
  text: { kind: 'none', len: 0 },
  leaf: null,
  scope: [],
};

const meta = {
  snapshotVersion: 1,
  extractorVersion: '0.1.0',
  url: 'https://example.com/',
  viewport: { width: 800, height: 600 },
  devicePixelRatio: 2,
  documentSize: { width: 800, height: 600 },
  counts: { nodes: 1, visited: 1, styled: 0, omitted: 0, shadowRoots: 0 },
  truncated: false,
  settled: true,
  durations: { stabilise: 300, deepScan: 0, structure: 1, styles: 0, total: 301 },
};

describe('scanOperation wire format', () => {
  it('accepts the messages a caller sends', () => {
    const start = { type: 'scan.start', requestId: 'r1', payload: { deep: false, redactText: true } };
    const cancel = { type: 'scan.cancel', requestId: 'r1' };
    expect(scanOperation.toHandler.parse(start)).toEqual(start);
    expect(scanOperation.toHandler.parse(cancel)).toEqual(cancel);
  });

  it('streams phase progress and node chunks, then finishes with the metadata', () => {
    const messages = [
      { type: 'scan.progress', requestId: 'r1', payload: { kind: 'phase', phase: 'structure', done: 2000 } },
      { type: 'scan.progress', requestId: 'r1', payload: { kind: 'chunk', seq: 0, nodes: [node] } },
      { type: 'scan.done', requestId: 'r1', payload: { scanId: 's1', meta, chunkCount: 1 } },
      { type: 'scan.error', requestId: 'r1', code: 'restricted_page', message: 'chrome://extensions/' },
    ];
    for (const message of messages) expect(scanOperation.toCaller.parse(message)).toEqual(message);
  });

  it(`rejects chunks of more than ${SCAN_CHUNK_NODES} nodes`, () => {
    const nodes = Array.from({ length: SCAN_CHUNK_NODES + 1 }, (_, id) => ({ ...node, id }));
    const chunk = { type: 'scan.progress', requestId: 'r1', payload: { kind: 'chunk', seq: 0, nodes } };
    expect(scanOperation.toCaller.safeParse(chunk).success).toBe(false);
  });

  it('offers the base error codes plus the scan-specific ones', () => {
    expect(scanOperation.errorCode.options).toEqual([
      'cancelled',
      'internal',
      'restricted_page',
      'no_access',
    ]);
  });

  it('rejects messages from another operation, without a request id, or with an unknown error code', () => {
    const payload = { deep: false, redactText: false };
    expect(
      scanOperation.toHandler.safeParse({ type: 'snapshot.start', requestId: 'r1', payload }).success,
    ).toBe(false);
    expect(scanOperation.toHandler.safeParse({ type: 'scan.start', payload }).success).toBe(false);
    expect(
      scanOperation.toCaller.safeParse({ type: 'scan.error', requestId: 'r1', code: 'oops', message: '' })
        .success,
    ).toBe(false);
  });

  it('rejects a start without options', () => {
    expect(
      scanOperation.toHandler.safeParse({ type: 'scan.start', requestId: 'r1', payload: {} }).success,
    ).toBe(false);
  });
});

describe('scanOperation types', () => {
  it('derives concrete request and error-code types', () => {
    expectTypeOf<ScanRequest>().toEqualTypeOf<{ deep: boolean; redactText: boolean }>();
    expectTypeOf<ScanErrorCode>().toEqualTypeOf<'cancelled' | 'internal' | 'restricted_page' | 'no_access'>();
  });
});
