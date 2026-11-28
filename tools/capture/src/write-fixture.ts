import { EXTRACTOR_VERSION } from '@component-atlas/extractor';
import { SNAPSHOT_VERSION } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { CaptureResult, CaptureTarget } from './capture-page';
import { FILES } from './config';

/** fixtures/pages/<slug>/meta.json: how and when the capture was made. */
export interface FixtureMeta {
  slug: string;
  url: string;
  finalUrl: string;
  capturedAt: string;
  viewport: CaptureTarget['viewport'];
  deep: boolean;
  browser: string;
  snapshotVersion: typeof SNAPSHOT_VERSION;
  extractorVersion: string;
  screenshot: { width: number; height: number; cropped: boolean };
  counts: CaptureResult['snapshot']['meta']['counts'];
  truncated: boolean;
  settled: boolean;
  durations: CaptureResult['snapshot']['meta']['durations'];
}

export interface WrittenFixture {
  dir: string;
  bytes: { snapshot: number; screenshot: number };
}

/** Writes snapshot.json.gz, screenshot.jpg and meta.json into `<outDir>/<slug>/`, replacing what was there. */
export async function writeFixture(
  outDir: string,
  slug: string,
  target: CaptureTarget,
  result: CaptureResult,
  { browserVersion, capturedAt }: { browserVersion: string; capturedAt: Date },
): Promise<WrittenFixture> {
  const dir = path.join(outDir, slug);
  await fs.mkdir(dir, { recursive: true });

  const { meta } = result.snapshot;
  // gzip headers carry no timestamp in Node, so equal snapshots give equal files.
  const snapshot = gzipSync(JSON.stringify(result.snapshot), { level: 9 });
  const fixtureMeta: FixtureMeta = {
    slug,
    url: target.url,
    finalUrl: result.finalUrl,
    capturedAt: capturedAt.toISOString(),
    viewport: target.viewport,
    deep: target.deep,
    browser: `chromium ${browserVersion}`,
    snapshotVersion: SNAPSHOT_VERSION,
    extractorVersion: EXTRACTOR_VERSION,
    screenshot: {
      width: target.viewport.width,
      height: result.screenshotHeight,
      cropped: result.screenshotHeight < meta.documentSize.height,
    },
    counts: meta.counts,
    truncated: meta.truncated,
    settled: meta.settled,
    durations: meta.durations,
  };

  await Promise.all([
    fs.writeFile(path.join(dir, FILES.snapshot), snapshot),
    fs.writeFile(path.join(dir, FILES.screenshot), result.screenshot),
    fs.writeFile(path.join(dir, FILES.meta), `${JSON.stringify(fixtureMeta, null, 2)}\n`),
  ]);
  return { dir, bytes: { snapshot: snapshot.byteLength, screenshot: result.screenshot.byteLength } };
}
