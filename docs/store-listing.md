# Chrome Web Store listing (draft)

Everything the store's developer dashboard asks for, ready to paste. Nothing has been submitted:
the publisher submits with their own developer account. Build the package with `pnpm zip` (see
[Package](#package)) and the screenshots with `pnpm store:screenshots` (see
[Graphics](#graphics)); what is left for the publisher is in [Ready to submit](#ready-to-submit).

## Store listing

**Name:** Component Atlas

**Summary** (132 characters at most; this one is 95):

> Find the reusable UI components on any page: cards, buttons, navs and forms, grouped and named.

**Description:**

> Component Atlas scans the page you are on and lists its UI components: every repeated card,
> button, navigation item, form and badge, grouped by structure and style into named components
> with their variants.
>
> Built for front-end and design-system engineers auditing a site, planning a migration or
> checking how consistent a UI really is.
>
> - Scan any page from the side panel. Components are grouped from the rendered page, so it works
>   whatever framework built the site.
> - Each component gets a name, a category, a confidence score, its variants (primary, outline,
>   with an icon…) and a thumbnail.
> - Hover a component to outline every instance on the page, pin it, or X-ray the whole page.
> - Fix what the tool got wrong: rename, merge, split or hide a component. Your corrections are
>   re-applied every time you scan the page again.
> - Export the inventory as JSON (with a published JSON Schema) or Markdown.
> - Your history of scans stays on your device.
>
> Private by design: nothing leaves your browser. There is no account, no server and no
> analytics. The extension reads a tab only after you click its icon there, and stores its
> results locally, where you can delete them at any time.

**Category:** Developer Tools

**Language:** English

## Single purpose

> Component Atlas has one purpose: to show a developer an inventory of the UI components on the
> page they are viewing, found by grouping repeated page structure, with tools to highlight,
> correct and export that inventory.

## Permission justifications

| Permission  | Justification for the dashboard                                                                                                                                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | The extension reads only the tab the user opened it on, after a click on its toolbar icon: it extracts that page's structure to find components, and captures the visible tab for component thumbnails. It needs no host permissions, and no access to any other tab. |
| `scripting` | The page scanner and the highlight overlay are injected with `chrome.scripting.executeScript` into the active tab when the user clicks **Scan page**. There is no content script declared in the manifest, so the extension runs on no page by itself.                |
| `sidePanel` | The inventory is shown in Chrome's side panel next to the page it describes, so the user can hover a component in the list and see its instances outlined on the page.                                                                                                |

No other permission is requested. The scan history is stored in IndexedDB on the extension's own
origin, which needs no permission, so the package does not ask for `storage`.

**Remote code:** No. All code is in the package; nothing is fetched or evaluated at run time.

**Data usage** (the dashboard's checkboxes): the extension collects none of the listed categories.
It reads website content (structure, short text samples, thumbnails) only to show it back to the
user, keeps it on the device, and transfers it to no one. Tick the three certifications: no sale
of data, no use or transfer unrelated to the single purpose, no use for creditworthiness or
lending.

**Privacy policy URL:** publish [`docs/privacy-policy.md`](privacy-policy.md) at a stable public
URL first (it is in a private repository), then paste that URL.

## Graphics

| Asset                | Size                | Status                                                                                                                                     |
| -------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension icon       | 128×128 PNG         | Placeholder, in the package: `apps/extension/public/icon/128.png` (with 16, 32 and 48 px), rendered from `apps/extension/assets/icon.svg`. |
| Screenshots (1 to 5) | 1280×800 or 640×400 | Three, from `pnpm store:screenshots` into `apps/extension/.output/store-screenshots/`.                                                     |
| Small promo tile     | 440×280             | Optional.                                                                                                                                  |
| Marquee promo tile   | 1400×560            | Optional.                                                                                                                                  |

### Icon

`apps/extension/assets/icon.svg` is the single source: four tiles on a dark plate, three alike (a
component found by its repeats) and one outlined (the highlighted instance). Its edges sit on an
8-unit grid, one pixel at 16 px. It is a placeholder: to replace it, edit or swap the SVG (keep the
128×128 `viewBox`), then run

```bash
pnpm icons
```

which renders `apps/extension/public/icon/{16,32,48,128}.png` with Playwright's Chromium (the same
SVG always gives the same bytes). Commit the PNGs: the build copies them and never needs a
browser. The manifest names them for `icons` and the toolbar action.

### Screenshots

```bash
pnpm store:screenshots
```

builds the extension, scans our own generated storefront (`fixtures/synthetic/large-page.html`,
seeded, so no real brand, product or person appears) in Playwright's Chromium, and writes
1280×800 PNGs to `apps/extension/.output/store-screenshots/` (git-ignored, next to the zip). Each
is the page (880 px) beside the panel (400 px, about Chrome's default side panel width):

1. `1-inventory.png`: **the inventory** after a scan and "Capture all": the components with
   thumbnails, names, categories, variant and instance counts.
2. `2-highlight.png`: **highlighting on the page**: the `ProductCard` row pinned, every card on
   the page outlined and numbered.
3. `3-detail.png`: **the component detail view**: the large thumbnail, "why this name", the
   confidence, the style summary and the variants.

The scenes and the page are fixed, so a re-run shows the same thing; only the scan time printed
in the panel's summary line differs from run to run. More scenes (X-ray, corrections and export)
are one entry each in `SCENES` in `apps/extension/e2e/store/screenshots.ts`.

## Package

```bash
pnpm zip
```

builds the extension and writes `apps/extension/.output/component-atlas-<version>-chrome.zip`,
then checks the packaged `manifest.json`: exactly the three permissions above, no host
permissions, no optional permissions and no content scripts, and every icon it names in the
package as a PNG of its declared size, or it exits 1. It warns if an icon size the store uses is
missing. It checks the package of the version in `apps/extension/package.json`, and that the
manifest carries that version in a form Chrome accepts; packages of earlier versions left in
`.output/` are ignored. The store refuses a version it has seen, so bump it before each upload.

## Ready to submit

The release candidate is **0.1.0** (`apps/extension/package.json`; what changed and its known
limits are in [`CHANGELOG.md`](../CHANGELOG.md)). What the repository provides, and what only the
publisher can do.

Done here (task 24, 2026-12-13, engine 0.10.0):

- [x] The package `apps/extension/.output/component-atlas-0.1.0-chrome.zip`, built and checked by
      `pnpm zip`: manifest version 0.1.0, exactly `activeTab`, `scripting` and `sidePanel`, no host
      or optional permissions, no content scripts, the four icons; no warnings.
- [x] The listing text, single purpose, permission justifications and data-usage answers above.
- [x] The privacy policy text: [`docs/privacy-policy.md`](privacy-policy.md).
- [x] A placeholder icon in all four sizes, and the three screenshots, regenerated from the 0.1.0
      build (`pnpm store:screenshots`).

Left for the publisher, in this order:

1. **Register a Chrome Web Store developer account** (one-time fee), verify it and set the
   publisher's contact email.
2. **Publish the privacy policy.** Fill in its contact line (the support email) in
   `docs/privacy-policy.md`, publish it at a stable public URL (the repository is private), and
   keep the URL for the dashboard's privacy tab.
3. **Replace the icon, if the placeholder is not to ship:** edit `apps/extension/assets/icon.svg`,
   then run `pnpm icons` and `pnpm zip` again, and use the new
   `apps/extension/public/icon/128.png` as the store icon. Skip this step to ship the placeholder.
4. **Upload** `apps/extension/.output/component-atlas-0.1.0-chrome.zip` in the dashboard, then
   fill in the listing from this file: the text, category and language, the three PNGs from
   `apps/extension/.output/store-screenshots/`, the permission justifications, the data-usage
   certifications and the privacy policy URL.
5. **Submit for review**, and record the outcome in `docs/mvp-checklist.md` (item 13).

For a later upload, bump `version` in `apps/extension/package.json` first (the store refuses a
version it has seen), run `pnpm zip`, and regenerate the screenshots after any UI change.
