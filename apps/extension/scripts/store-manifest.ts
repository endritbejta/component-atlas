/**
 * The install-time permissions the Chrome Web Store listing promises (plan
 * §10): exactly these, no host permissions and no content script in the
 * manifest. Deliberately not read from wxt.config.ts: a permission added
 * there must fail this check until the listing, the privacy policy and this
 * list are changed with it, and the user has agreed.
 */
export const STORE_PERMISSIONS = ['activeTab', 'scripting', 'storage', 'sidePanel'] as const;

/** Icon sizes the store and Chrome's UI use; the listing needs the 128 px one. */
export const STORE_ICON_SIZES = ['16', '32', '48', '128'] as const;

export interface ManifestReview {
  /** Breaks a promise the listing makes: the package must not be submitted. */
  errors: string[];
  /** Missing for a store submission, but not a broken promise. */
  warnings: string[];
}

/** Checks a packaged manifest.json against what the store listing and privacy policy say. */
export function reviewStoreManifest(manifest: unknown): ManifestReview {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (typeof manifest !== 'object' || manifest === null)
    return { errors: ['manifest.json is not an object'], warnings };
  const field = (name: string): unknown => (manifest as Record<string, unknown>)[name];

  if (field('manifest_version') !== 3) errors.push('manifest_version is not 3');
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

  const icons = field('icons');
  const iconSizes = typeof icons === 'object' && icons !== null ? Object.keys(icons) : [];
  const missing = STORE_ICON_SIZES.filter((size) => !iconSizes.includes(size));
  if (missing.length > 0) warnings.push(`no icon of ${missing.join(', ')} px (the listing needs 128 px)`);
  return { errors, warnings };
}
