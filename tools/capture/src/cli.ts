import { chromium, type Browser } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { USAGE, parseCommand, type Command } from './args';
import { archivePage } from './archive-page';
import type { CaptureOutput } from './args';
import { capturePage, type CaptureTarget } from './capture-page';
import { Corpus } from './corpus';
import { CaptureError } from './errors';
import { writeFixture } from './write-fixture';

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

/** Captures one page and writes its fixture. Logs one summary line. */
async function captureOne(
  browser: Browser,
  slug: string,
  target: CaptureTarget,
  outDir: string,
): Promise<void> {
  const result = await capturePage(browser, target);
  const written = await writeFixture(outDir, slug, target, result, {
    browserVersion: browser.version(),
    capturedAt: new Date(),
  });
  const { counts, durations, truncated, settled } = result.snapshot.meta;
  const flags = [truncated && 'TRUNCATED', !settled && 'unsettled'].filter(Boolean).join(' ');
  console.log(
    `✓ ${slug}: ${counts.nodes} nodes (${counts.styled} styled, ${counts.omitted} omitted), ` +
      `structure ${durations.structure} ms, styles ${durations.styles} ms; ` +
      `snapshot ${kb(written.bytes.snapshot)}, screenshot ${kb(written.bytes.screenshot)} ${flags}`.trimEnd(),
  );
}

/** Records one page's network archive. Logs one summary line. */
async function archiveOne(
  browser: Browser,
  slug: string,
  target: CaptureTarget,
  outDir: string,
): Promise<void> {
  const meta = await archivePage(browser, slug, target, outDir);
  console.log(`✓ ${slug}: archive ${kb(meta.bytes)} (${meta.finalUrl})`);
}

const CAPTURE: Record<CaptureOutput, typeof captureOne> = { fixture: captureOne, archive: archiveOne };

async function run(command: Command): Promise<number> {
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    if (command.kind === 'single') {
      const { slug, url, viewport, deep, output, outDir } = command;
      await CAPTURE[output](browser, slug, { url, viewport, deep }, outDir);
      return 0;
    }

    const corpus = Corpus.parse(await fs.readFile(command.listPath, 'utf8'));
    const entries = corpus.entries.filter((entry) => !command.only || command.only.has(entry.slug));
    const captured = new Set<string>();
    const failures: string[] = [];
    for (const entry of entries) {
      try {
        await CAPTURE[command.output](
          browser,
          entry.slug,
          { url: entry.url, viewport: command.viewport, deep: entry.deep },
          command.outDir,
        );
        captured.add(entry.slug);
      } catch (error) {
        // One broken site should not lose the rest of the batch.
        failures.push(entry.slug);
        console.error(`✗ ${entry.slug}: ${describe(error)}`);
      }
    }
    // `captured` dates the snapshots; an archive leaves them as they are.
    if (command.output === 'fixture') {
      const today = new Date().toISOString().slice(0, 10);
      await fs.writeFile(command.listPath, corpus.withCaptured(captured, today).format());
    }
    console.log(
      `\n${captured.size}/${entries.length} captured into ${path.relative(process.cwd(), command.outDir)}`,
    );
    return failures.length === 0 ? 0 : 1;
  } finally {
    await browser.close();
  }
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? ` (${error.cause.message.split('\n', 1)[0] ?? ''})` : '';
  return `${error.message}${cause}`;
}

async function main(): Promise<void> {
  let command: Command;
  try {
    command = parseCommand(process.argv.slice(2), process.cwd());
  } catch (error) {
    console.error(`${describe(error)}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  try {
    process.exitCode = await run(command);
  } catch (error) {
    console.error(error instanceof CaptureError ? describe(error) : error);
    process.exitCode = 1;
  }
}

await main();
