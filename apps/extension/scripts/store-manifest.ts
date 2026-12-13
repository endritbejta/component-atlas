/**
 * The install-time permissions the Chrome Web Store listing promises (plan
 * §10): exactly these, no host permissions and no content script in the
 * manifest. Deliberately not read from wxt.config.ts: a permission added
 * there must fail this check until the listing, the privacy policy and this
 * list are changed with it, and the user has agreed. No `storage`: the
 * history is IndexedDB, which needs no permission, and reviewers reject
 * permissions a package does not use.
 */
export const STORE_PERMISSIONS = ['activeTab', 'scripting', 'sidePanel'] as const;

/** Icon sizes the store and Chrome's UI use; the listing needs the 128 px one. */
export const STORE_ICON_SIZES = ['16', '32', '48', '128'] as const;
export type StoreIconSize = (typeof STORE_ICON_SIZES)[number];

/**
 * Where each icon is, relative to the package root (and to `public/`, which
 * WXT copies there). `pnpm icons` writes them; the manifest names them for
 * both `icons` and the toolbar action.
 */
export const STORE_ICONS: Readonly<Record<StoreIconSize, string>> = {
  '16': 'icon/16.png',
  '32': 'icon/32.png',
  '48': 'icon/48.png',
  '128': 'icon/128.png',
};

/**
 * The store package's file name, as `wxt zip` writes it (WXT would otherwise
 * name it after the scoped package, `component-atlasextension`).
 */
export const STORE_ARTIFACT_TEMPLATE = 'component-atlas-{{version}}-{{browser}}.zip';

/** The Chrome package `pnpm zip` writes for `version`. */
export const storePackageName = (version: string): string =>
  STORE_ARTIFACT_TEMPLATE.replace('{{version}}', version).replace('{{browser}}', 'chrome');

/**
 * A version Chrome accepts: one to four dot-separated integers of 0 to 65535,
 * without leading zeros. The store also refuses a version it has seen before.
 */
const CHROME_VERSION = /^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}$/;

export function isChromeVersion(version: string): boolean {
  return CHROME_VERSION.test(version) && version.split('.').every((part) => Number(part) <= 65_535);
}

export interface ManifestReview {
  /** Breaks a promise the listing makes: the package must not be submitted. */
  errors: string[];
  /** Missing for a store submission, but not a broken promise. */
  warnings: string[];
}

/** Reads a file of the package by its manifest path; null when the package lacks it. */
export type PackageReader = (file: string) => Uint8Array | null;

/** What a review may also check the manifest against. */
export interface PackageContext {
  /** The package's files: every icon the manifest names must be among them. */
  readonly readFile?: PackageReader;
  /** The version the package is released as (`apps/extension/package.json`). */
  readonly version?: string;
}

/**
 * Checks a packaged manifest.json against what the store listing and privacy
 * policy say. With `readFile`, also checks that every icon the manifest names
 * is in the package, as a PNG of its declared size; with `version`, that the
 * manifest is released as that version.
 */
export function reviewStoreManifest(
  manifest: unknown,
  { readFile, version }: PackageContext = {},
): ManifestReview {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (typeof manifest !== 'object' || manifest === null)
    return { errors: ['manifest.json is not an object'], warnings };
  const field = (name: string): unknown => (manifest as Record<string, unknown>)[name];

  if (field('manifest_version') !== 3) errors.push('manifest_version is not 3');
  errors.push(...reviewVersion(field('version'), version));
  const permissions = field('permissions');
  const listed = Array.isArray(permissions) ? permissions.map(String) : [];
  const expected = [...STORE_PERMISSIONS].sort();
  if (JSON.stringify([...listed].sort()) !== JSON.stringify(expected))
    errors.push(`permissions are [${listed.join(', ')}], expected exactly [${STORE_PERMISSIONS.join(', ')}]`);
  for (const name of [
    'host_permissions',
    'optional_host_permissions',
    'optional_permissions',
    'content_scripts',
  ]) {
    const value = field(name);
    if (value !== undefined && !(Array.isArray(value) && value.length === 0))
      errors.push(`${name} is present: ${JSON.stringify(value)}`);
  }

  const icons = iconMap(field('icons'));
  const missing = STORE_ICON_SIZES.filter((size) => !(size in icons));
  if (missing.length > 0) warnings.push(`no icon of ${missing.join(', ')} px (the listing needs 128 px)`);
  if (readFile) {
    const action = field('action');
    const actionIcons = iconMap(
      typeof action === 'object' && action !== null
        ? (action as Record<string, unknown>).default_icon
        : undefined,
    );
    errors.push(...reviewIconFiles({ ...icons, ...actionIcons }, readFile));
  }
  return { errors, warnings };
}

function reviewVersion(declared: unknown, expected: string | undefined): string[] {
  if (typeof declared !== 'string' || !isChromeVersion(declared))
    return [`version ${JSON.stringify(declared)} is not a Chrome extension version`];
  if (expected !== undefined && declared !== expected)
    return [`version is ${declared}, but the package is released as ${expected}`];
  return [];
}

/** A manifest icon dictionary (`{ "16": "icon/16.png" }`), keeping only well-formed entries. */
function iconMap(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function reviewIconFiles(icons: Readonly<Record<string, string>>, readFile: PackageReader): string[] {
  return Object.entries(icons).flatMap(([size, file]) => {
    const bytes = readFile(file);
    if (!bytes) return [`icon ${file} is not in the package`];
    const actual = pngSize(bytes);
    if (!actual) return [`icon ${file} is not a PNG`];
    if (String(actual.width) !== size || String(actual.height) !== size)
      return [`icon ${file} is ${actual.width}×${actual.height}, declared as ${size} px`];
    return [];
  });
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A PNG's pixel size, from its IHDR chunk (always first, at a fixed offset); null if `bytes` is not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const isPng = bytes.length >= 24 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  if (!isPng) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
