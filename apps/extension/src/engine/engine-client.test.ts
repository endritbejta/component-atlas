import { analyzeSnapshot } from '@component-atlas/engine';
import { createMemoryTransportPair, OperationError } from '@component-atlas/messaging';
import { SNAPSHOT_VERSION, type NodeRecord, type Snapshot } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { EngineClient, type EngineConnection } from './engine-client';
import { serveEngine } from './serve-engine';

/** html > body > three structurally identical <article>s, each with a heading and a paragraph. */
function cardsSnapshot(): Snapshot {
  const nodes: NodeRecord[] = [];
  const add = (parent: number, tag: string, rect: NodeRecord['rect'], text = '') => {
    const id = nodes.length;
    nodes.push({
      id,
      parent,
      depth: parent < 0 ? 0 : (nodes[parent]?.depth ?? 0) + 1,
      tag,
      role: null,
      classes: [],
      attrs: {},
      rect,
      text: text ? { kind: 'short', len: text.length, sample: text } : { kind: 'none', len: 0 },
      leaf: text ? 'text' : null,
      scope: [],
    });
    return id;
  };
  const html = add(-1, 'html', [0, 0, 1000, 2000]);
  const body = add(html, 'body', [8, 8, 984, 1984]);
  for (let i = 0; i < 3; i++) {
    const card = add(body, 'article', [8, 8 + i * 200, 300, 180]);
    add(card, 'h3', [16, 16 + i * 200, 280, 24], `Card ${i}`);
    add(card, 'p', [16, 48 + i * 200, 280, 40], 'Body text');
  }
  return {
    meta: {
      snapshotVersion: SNAPSHOT_VERSION,
      extractorVersion: 'test',
      url: 'https://example.test/',
      viewport: { width: 1000, height: 800 },
      devicePixelRatio: 1,
      documentSize: { width: 1000, height: 2000 },
      counts: { nodes: nodes.length, visited: nodes.length, styled: 0, omitted: 0, shadowRoots: 0 },
      truncated: false,
      settled: true,
      durations: { stabilise: 0, deepScan: 0, structure: 0, styles: 0, total: 0 },
    },
    nodes,
  };
}

/** An engine served over an in-memory pair, as the worker serves it over postMessage. */
function memoryEngine() {
  const connections: ReturnType<typeof createMemoryTransportPair>[] = [];
  const client = new EngineClient((): EngineConnection => {
    const pair = createMemoryTransportPair();
    serveEngine(pair.b);
    connections.push(pair);
    return {
      transport: pair.a,
      dispose: () => {
        pair.close('Engine stopped.');
      },
    };
  });
  return { client, connections };
}

async function failureOf(promise: Promise<unknown>): Promise<OperationError> {
  const error: unknown = await promise.then(
    () => new Error('Expected the call to fail.'),
    (rejection: unknown) => rejection,
  );
  if (!(error instanceof OperationError)) throw error;
  return error;
}

const withoutTimings = (analysis: ReturnType<typeof analyzeSnapshot>) => ({ ...analysis, timings: null });

describe('EngineClient over the engine RPC', () => {
  it('returns exactly what analyzeSnapshot returns locally, timings aside', async () => {
    const { client } = memoryEngine();
    const snapshot = cardsSnapshot();

    const remote = await client.analyze(snapshot);

    expect(withoutTimings(remote)).toEqual(withoutTimings(analyzeSnapshot(snapshot)));
    expect(remote.atoms.map((atom) => atom.instances)).toContainEqual([2, 5, 8]);
  });

  it('reports a broken snapshot as `invalid_snapshot`, not as a crash', async () => {
    const { client } = memoryEngine();
    const snapshot = cardsSnapshot();
    const [first, second] = snapshot.nodes;
    if (!first || !second) throw new Error('fixture too small');
    snapshot.nodes[0] = second; // ids no longer match indices

    const error = await failureOf(client.analyze(snapshot));

    expect(error.code).toBe('invalid_snapshot');
  });

  it('rejects with `cancelled` when the caller aborts', async () => {
    const { client } = memoryEngine();

    const error = await failureOf(client.analyze(cardsSnapshot(), { signal: AbortSignal.abort() }));

    expect(error.code).toBe('cancelled');
  });

  it('starts a new connection after the previous one was lost', async () => {
    const { client, connections } = memoryEngine();
    const pending = client.analyze(cardsSnapshot());
    connections[0]?.close('Engine worker failed: out of memory');

    expect(await failureOf(pending)).toMatchObject({ code: 'internal', message: /out of memory/ });
    await expect(client.analyze(cardsSnapshot())).resolves.toMatchObject({ counts: { nodes: 11 } });
    expect(connections).toHaveLength(2);
  });
});
