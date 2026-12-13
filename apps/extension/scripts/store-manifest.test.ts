import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { UserManifest } from 'wxt';
import wxtConfig from '../wxt.config';
import {
  STORE_ICONS,
  STORE_PERMISSIONS,
  isChromeVersion,
  pngSize,
  reviewStoreManifest,
  storePackageName,
  type PackageReader,
} from './store-manifest';

const manifest = (fields: Record<string, unknown> = {}) => ({
  manifest_version: 3,
  name: 'Component Atlas',
  version: '0.1.0',
  permissions: ['activeTab', 'scripting', 'sidePanel'],
  icons: STORE_ICONS,
  ...fields,
});

/** A minimal PNG header (signature + IHDR) of the given size: all pngSize reads. */
function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** A package holding every store icon at its declared size, plus `overrides`. */
const packageWith =
  (overrides: Record<string, Uint8Array | null> = {}): PackageReader =>
  (file) => {
    if (file in overrides) return overrides[file] ?? null;
    const size = Object.entries(STORE_ICONS).find(([, icon]) => icon === file)?.[0];
    return size ? pngHeader(Number(size), Number(size)) : null;
  };

/** The manifest wxt.config.ts declares: a plain object, which this test requires so it can be read without WXT. */
function declaredManifest(): UserManifest {
  const { manifest } = wxtConfig;
  if (typeof manifest !== 'object' || manifest instanceof Promise)
    throw new Error('wxt.config.ts must declare its manifest as a plain object');
  return manifest;
}

describe('the store permissions', () => {
  // Pinned on purpose: adding a permission must be a deliberate change to this
  // test, the listing and the privacy policy, never a side effect.
  it('are exactly activeTab, scripting and sidePanel', () => {
    expect(STORE_PERMISSIONS).toEqual(['activeTab', 'scripting', 'sidePanel']);
  });

  it('are what wxt.config.ts asks for, with no host permissions', () => {
    const requested = declaredManifest();
    expect([...(requested.permissions ?? [])].sort()).toEqual([...STORE_PERMISSIONS].sort());
    expect(requested.host_permissions).toBeUndefined();
    expect(requested.content_scripts).toBeUndefined();
  });
});

describe('reviewStoreManifest', () => {
  it('accepts exactly the three permissions in any order, with no host access', () => {
    expect(reviewStoreManifest(manifest({ permissions: ['sidePanel', 'scripting', 'activeTab'] }))).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it.each([
    [{ permissions: ['activeTab', 'scripting', 'sidePanel', 'storage'] }, /permissions are/],
    [{ permissions: ['activeTab', 'scripting', 'sidePanel', 'tabs'] }, /permissions are/],
    [{ permissions: ['activeTab', 'scripting'] }, /permissions are/],
    [{ host_permissions: ['<all_urls>'] }, /host_permissions is present/],
    [{ optional_host_permissions: ['https://*/*'] }, /optional_host_permissions is present/],
    [{ optional_permissions: ['downloads'] }, /optional_permissions is present/],
    [{ content_scripts: [{ matches: ['<all_urls>'], js: ['a.js'] }] }, /content_scripts is present/],
    [{ manifest_version: 2 }, /manifest_version is not 3/],
  ])('rejects %j', (fields, message) => {
    expect(reviewStoreManifest(manifest(fields)).errors).toEqual([expect.stringMatching(message)]);
  });

  it('warns, without failing, when the icons the listing needs are missing', () => {
    expect(reviewStoreManifest(manifest({ icons: undefined }))).toEqual({
      errors: [],
      warnings: ['no icon of 16, 32, 48, 128 px (the listing needs 128 px)'],
    });
  });

  it('rejects something that is not a manifest', () => {
    expect(reviewStoreManifest(null).errors).toEqual(['manifest.json is not an object']);
  });
});

describe('reviewStoreManifest with the package files', () => {
  const withAction = manifest({ action: { default_icon: STORE_ICONS } });

  it('accepts icons that are in the package as PNGs of their declared size', () => {
    expect(reviewStoreManifest(withAction, { readFile: packageWith() })).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it('rejects an icon that is missing, not a PNG or the wrong size', () => {
    const review = reviewStoreManifest(withAction, {
      readFile: packageWith({
        'icon/16.png': null,
        'icon/32.png': new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        'icon/48.png': pngHeader(64, 64),
      }),
    });
    expect(review.errors).toEqual([
      'icon icon/16.png is not in the package',
      'icon icon/32.png is not a PNG',
      'icon icon/48.png is 64×64, declared as 48 px',
    ]);
  });

  it('checks the toolbar action icons too', () => {
    const review = reviewStoreManifest(manifest({ action: { default_icon: { '16': 'action/16.png' } } }), {
      readFile: packageWith(),
    });
    expect(review.errors).toEqual(['icon action/16.png is not in the package']);
  });
});

describe('the released version', () => {
  it('is the version the package is released as', () => {
    expect(reviewStoreManifest(manifest(), { version: '0.1.0' }).errors).toEqual([]);
    expect(reviewStoreManifest(manifest(), { version: '0.2.0' }).errors).toEqual([
      'version is 0.1.0, but the package is released as 0.2.0',
    ]);
  });

  it.each([undefined, '', '0.1.0-rc.1', '01.0', '1.2.3.4.5', '70000'])(
    'rejects %j, which Chrome would refuse',
    (version) => {
      expect(isChromeVersion(String(version))).toBe(false);
      expect(reviewStoreManifest(manifest({ version })).errors).toEqual([
        expect.stringMatching(/is not a Chrome extension version/),
      ]);
    },
  );

  it.each(['0.1.0', '1', '1.0.0.65535'])('accepts %s', (version) => {
    expect(isChromeVersion(version)).toBe(true);
  });

  // `pnpm zip` checks this file by name, so a package of an earlier version left in .output is ignored.
  it('names the package after the version, as wxt.config.ts has WXT write it', () => {
    expect(storePackageName('0.1.0')).toBe('component-atlas-0.1.0-chrome.zip');
    expect(wxtConfig.zip?.artifactTemplate).toBe('component-atlas-{{version}}-{{browser}}.zip');
  });
});

describe('the committed icons', () => {
  const publicDir = path.resolve(import.meta.dirname, '../public');

  it.each(Object.entries(STORE_ICONS))(
    '%s px is a PNG of that size (re-render with `pnpm icons`)',
    (size, file) => {
      expect(pngSize(fs.readFileSync(path.join(publicDir, file)))).toEqual({
        width: Number(size),
        height: Number(size),
      });
    },
  );
});
