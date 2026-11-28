import { pageLabelsSchema } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR, SNAPSHOT_FILE, loadFixture } from './fixtures';
import { LABELS_FILE, emptyLabels, readLabels, serialiseLabels, writeLabels } from './labels';

let dir: string;

beforeEach(async () => {
  // A scratch fixture: a real snapshot, so labels are checked against real bytes.
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-labels-'));
  await fs.copyFile(
    path.join(DEFAULT_PAGES_DIR, 'shop-scrapeme-woo', SNAPSHOT_FILE),
    path.join(dir, SNAPSHOT_FILE),
  );
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('labels files', () => {
  it('reads null for a page nobody labelled yet', async () => {
    expect(await readLabels(dir)).toBeNull();
  });

  it('round-trips labels and records the snapshot they were made on', async () => {
    const { snapshot } = await loadFixture(dir);
    const labels = await emptyLabels(dir, snapshot);
    labels.components.push({
      id: 'card',
      name: 'Card',
      synonyms: ['Tile'],
      category: 'card',
      instances: [75, 85],
    });
    const sha = await writeLabels(dir, labels);

    const stored = await readLabels(dir);
    expect(stored).toEqual({ labels, sha256: sha });
    expect(labels.snapshot.nodeCount).toBe(snapshot.nodes.length);
  });

  it('keeps instance and synonym lists on one line', () => {
    const text = serialiseLabels({
      labelsVersion: 1,
      snapshot: { sha256: 'a'.repeat(64), nodeCount: 10, extractorVersion: '0.1.0' },
      status: 'draft',
      reviewedBy: null,
      components: [
        {
          id: 'card',
          name: 'Card',
          synonyms: ['A "quoted" name', 'B'],
          category: 'card',
          instances: [1, 2, 3],
        },
      ],
      notes: '',
    });
    expect(text).toContain('"instances": [1, 2, 3]');
    expect(text).toContain('"synonyms": ["A \\"quoted\\" name", "B"]');
    expect(pageLabelsSchema.parse(JSON.parse(text))).toBeTruthy();
  });

  it('refuses labels made on another snapshot', async () => {
    const { snapshot } = await loadFixture(dir);
    const labels = {
      ...(await emptyLabels(dir, snapshot)),
      snapshot: { sha256: 'b'.repeat(64), nodeCount: 293, extractorVersion: '0.1.0' },
    };
    await expect(writeLabels(dir, labels)).rejects.toThrow(AtlasError);

    await fs.writeFile(path.join(dir, LABELS_FILE), JSON.stringify(labels));
    await expect(readLabels(dir)).rejects.toThrow('was made on another snapshot');
  });

  it('refuses a malformed file with the path of each problem', async () => {
    await fs.writeFile(path.join(dir, LABELS_FILE), JSON.stringify({ labelsVersion: 1, status: 'final' }));
    const error = await readLabels(dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AtlasError);
    expect(String(error)).toMatch(/snapshot: /);
    expect(String(error)).toMatch(/status: /);
  });
});
