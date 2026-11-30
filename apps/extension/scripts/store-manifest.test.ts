import { describe, expect, it } from 'vitest';
import { reviewStoreManifest } from './store-manifest';

const icons = { '16': 'icon/16.png', '32': 'icon/32.png', '48': 'icon/48.png', '128': 'icon/128.png' };
const manifest = (fields: Record<string, unknown> = {}) => ({
  manifest_version: 3,
  name: 'Component Atlas',
  permissions: ['activeTab', 'scripting', 'storage', 'sidePanel'],
  icons,
  ...fields,
});

describe('reviewStoreManifest', () => {
  it('accepts exactly the four permissions in any order, with no host access', () => {
    expect(
      reviewStoreManifest(manifest({ permissions: ['sidePanel', 'storage', 'scripting', 'activeTab'] })),
    ).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it.each([
    [{ permissions: ['activeTab', 'scripting', 'storage', 'sidePanel', 'tabs'] }, /permissions are/],
    [{ permissions: ['activeTab', 'scripting', 'storage'] }, /permissions are/],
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
