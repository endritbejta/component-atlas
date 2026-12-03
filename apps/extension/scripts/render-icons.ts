// `pnpm icons`: renders assets/icon.svg to the PNGs the manifest names (public/icon/<size>.png).
// The PNGs are committed, so building never needs a browser; re-run this after editing the SVG.
import { chromium, type Browser } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { STORE_ICON_SIZES, STORE_ICONS } from './store-manifest';

const EXTENSION_ROOT = path.resolve(import.meta.dirname, '..');
const ICON_SOURCE = path.join(EXTENSION_ROOT, 'assets/icon.svg');
const PUBLIC_DIR = path.join(EXTENSION_ROOT, 'public');

/**
 * One size, rasterised by Chromium at exactly `size` CSS px and a device
 * scale of 1, rather than downscaled from a larger render, so the SVG's
 * pixel grid lands on whole pixels. The page background is omitted, so the
 * plate's rounded corners stay transparent.
 */
async function renderIcon(browser: Browser, svg: string, size: number): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  try {
    // Inline, so it is laid out and painted before the screenshot, with no image to decode.
    await page.setContent(
      `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    return await page.screenshot({ omitBackground: true });
  } finally {
    await page.close();
  }
}

async function main(): Promise<number> {
  if (!fs.existsSync(ICON_SOURCE)) {
    console.error(`No icon source at ${ICON_SOURCE}.`);
    return 1;
  }
  const svg = fs.readFileSync(ICON_SOURCE, 'utf8');
  const browser = await chromium.launch();
  try {
    for (const size of STORE_ICON_SIZES) {
      const file = path.join(PUBLIC_DIR, STORE_ICONS[size]);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, await renderIcon(browser, svg, Number(size)));
      console.log(`${path.relative(EXTENSION_ROOT, file)}: ${size}×${size}`);
    }
  } finally {
    await browser.close();
  }
  return 0;
}

process.exitCode = await main();
