# Chrome Web Store listing (draft)

Everything the store's developer dashboard asks for, ready to paste. Nothing has been submitted:
the publisher submits with their own developer account. Build the package with `pnpm zip` (see
[Package](#package)).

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

| Permission  | Justification for the dashboard                                                                                                                                                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | The extension reads only the tab the user opened it on, after a click on its toolbar icon: it extracts that page's structure to find components, and captures the visible tab for component thumbnails. It needs no host permissions, and no access to any other tab.   |
| `scripting` | The page scanner and the highlight overlay are injected with `chrome.scripting.executeScript` into the active tab when the user clicks **Scan page**. There is no content script declared in the manifest, so the extension runs on no page by itself.                  |
| `storage`   | **Resolve before submitting.** The scan history is stored in IndexedDB on the extension's origin, which needs no permission, and no `chrome.storage` API is used. Either remove the permission or write the justification for the feature that will use it (see below). |
| `sidePanel` | The inventory is shown in Chrome's side panel next to the page it describes, so the user can hover a component in the list and see its instances outlined on the page.                                                                                                  |

**Remote code:** No. All code is in the package; nothing is fetched or evaluated at run time.

**Data usage** (the dashboard's checkboxes): the extension collects none of the listed categories.
It reads website content (structure, short text samples, thumbnails) only to show it back to the
user, keeps it on the device, and transfers it to no one. Tick the three certifications: no sale
of data, no use or transfer unrelated to the single purpose, no use for creditworthiness or
lending.

**Privacy policy URL:** publish [`docs/privacy-policy.md`](privacy-policy.md) at a stable public
URL first (it is in a private repository), then paste that URL.

### Open decision: the `storage` permission

The plan (§10) lists `activeTab`, `scripting`, `storage` and `sidePanel` as the install-time
permissions, and the manifest requests exactly those. But the code calls no `chrome.storage` API:
the history uses IndexedDB, which any extension page can use without a permission. The store's
policies ask for the narrowest permissions, and reviewers reject packages that request a
permission they do not use. `storage` adds no install warning, so removing it costs users
nothing. Changing the manifest is the publisher's decision: remove it (and update this listing,
the privacy policy, `scripts/store-manifest.ts` and the plan), or keep it with a real use.

## Graphics

| Asset                | Size                | Status                                                                                        |
| -------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| Extension icon       | 128×128 PNG         | **Missing.** The package has no icons yet (`pnpm zip` warns). Add 16, 32, 48 and 128 px PNGs. |
| Screenshots (1 to 5) | 1280×800 or 640×400 | To take; see the list below.                                                                  |
| Small promo tile     | 440×280             | Optional.                                                                                     |
| Marquee promo tile   | 1400×560            | Optional.                                                                                     |

Screenshots to take, each at 1280×800 with the side panel open on a public page whose owner would
not object (or on the synthetic fixtures, `fixtures/synthetic/large-page.html`):

1. **The inventory.** A shop category page scanned: the list of components with thumbnails,
   names, categories and instance counts.
2. **Hover outlines.** The pointer on the product card row, every card on the page outlined.
3. **X-ray.** Every component outlined at once, each in its own colour.
4. **Component detail.** A component with several variants: the large thumbnail, the "why this
   name" line, the variant thumbnails and the parts.
5. **Corrections and export.** A renamed component with its `edited` badge and the overrides bar,
   and the JSON and Markdown export buttons.

## Package

```bash
pnpm zip
```

builds the extension and writes `apps/extension/.output/component-atlas-<version>-chrome.zip`,
then checks the packaged `manifest.json`: exactly the four permissions above, no host permissions,
no optional permissions and no content scripts, or it exits 1. It warns about missing icons.
Before a submission, bump `version` in `apps/extension/package.json`; the store refuses a version
it has seen.
