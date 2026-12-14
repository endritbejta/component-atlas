# Component Atlas

Component Atlas is a local-first developer tool. It scans a web page and finds reusable UI
components (cards, buttons, navs, forms) by grouping repeated DOM structures. It ships as a Chrome
Manifest V3 extension with its UI in the side panel. It has no backend, and it sends no page data
anywhere.

> **Status:** release candidate 0.1.0 (task 24; [`CHANGELOG.md`](CHANGELOG.md),
> [`docs/release-0.1.0.md`](docs/release-0.1.0.md)), ready for the Gate 1 testers and the store; see
> [`docs/mvp-checklist.md`](docs/mvp-checklist.md) for where each §10 item stands. A scan in the side panel extracts a
> versioned snapshot of the page, runs the engine on it in a Web Worker and lists the page's
> components: clusters of near-duplicate atoms, with their parts folded in, a deterministic name
> and category, their variants and a confidence score. Hovering, pinning or X-raying a component
> outlines all of its instances on the page through an overlay; selecting a variant outlines only
> its instances. Every scan is saved in IndexedDB, and the panel lists, reopens and deletes past
> scans. The user can rename, hide, merge and split components; these overrides survive rescans.
> Each component and variant gets a thumbnail cropped from a capture of the visible tab, saved
> with its scan. The inventory exports as versioned JSON and as Markdown, thumbnails optional. A
> Playwright CLI captures the same snapshots into a frozen fixture corpus, `pnpm atlas` reports
> the engine over it, `pnpm label` edits ground-truth labels and `pnpm atlas eval` scores the
> engine against them, names included, with a regression rule. `pnpm bench` times scans
> end to end against the plan's budgets, on generated pages and the corpus replayed offline.

## Architecture

```
 toolbar click ──▶ background (service worker, stateless)
                    └─ action.onClicked → sidePanel.open()   ← also grants activeTab

 side panel (React)                                 page (content script, injected on demand)
 ├─ PageConnection.open() ── executeScript ───────▶ page.content.ts → PageSession
 │    one chrome.tabs.connect port, kept open ────▶   scan            → extractPage + RegistryBuilder
 │    scanTab(): SnapshotAssembler ◀── chunks ────┘   highlight(.clear), scrollTo, measure → Overlay
 │    PageClient (scanId) ── highlight… ──────────▶   page.changed (subscription)  ElementRegistry
 │    ThumbnailCapturer ── capture.frame/hide/… ──▶   measureFrame, OverlayLeases, scrollWindow
 │      └─ chrome.tabs.captureVisibleTab → crop + WebP in the panel (OffscreenCanvas)
 ├─ EngineClient ── workerTransport ──▶ engine.worker.ts: serveEngine → analyzeSnapshot
 │    upload(): each scan chunk relayed ──▶   snapshot.chunk → SnapshotInbox; analyze → facts
 ├─ AtlasStore (packages/storage) ──▶ IndexedDB on the extension's origin: pages, scans,
 │                                     analyses, thumbnails, override logs
 └─ applyOverrides(analysis, log) (packages/inventory) ──▶ the inventory listed and exported
```

- **A scan** runs `extractPage()` from `packages/extractor` in the page, then streams the
  snapshot's nodes to the panel as `chunk` progress messages of 1,000 nodes and finishes with a
  `scanId` and the metadata. While it streams, the page script indexes the same nodes into an
  element registry. The panel relays each chunk, as it arrives, to the engine in a Web Worker
  (`snapshot.chunk`); the worker reassembles and checks the snapshot (chunk order, node count),
  and `analyze` returns the analysis with the snapshot's hash and statistics, which the history
  keeps. The panel never holds, copies or serialises the whole snapshot, so no panel task grows
  with the page (see [Performance](#performance)). The worker runs on the extension's origin,
  because page CSP can forbid workers in content scripts.
- **After the scan** the same port carries the page operations (`packages/schema/src/page.ts`):
  `highlight` (a layer, coloured groups of node ids), `highlight.clear`, `scrollTo`, `measure`
  (its result is the plan's `rects`) and `page.changed`, a subscription that reports how much of
  the scanned DOM has changed. Each names its scan, so the page answers `stale_scan` instead of
  outlining the wrong elements after a rescan or reload. Thumbnails add `capture.frame`,
  `capture.hide`, `capture.release`, `scrollWindow` and the `viewport.changed` subscription; see
  [Thumbnails](#thumbnails).

- **Operations** are the unit of messaging. `defineOperation()` in `packages/schema` declares one
  request → progress\* → result | error exchange, and produces the Zod schemas for both directions.
  The error codes are typed: every operation has `cancelled` and `internal`, and adds its own.
- **The messaging layer** (`packages/messaging`) runs operations over any `Transport`.
  `callOperation` is the caller side: progress callback, `AbortSignal` cancellation, typed
  `OperationError`. `handleOperation` is the handler side: abort on cancel or disconnect, and
  unexpected throws mapped to `internal`. Both validate every message they send and receive.
  Malformed messages go to a protocol-error reporter; they're never silently dropped.
- **Transports** adapt real channels: `chromePortTransport` (extension), `workerTransport` (a
  Worker, a worker's `self` or any MessagePort) and `createMemoryTransportPair` (tests). Messages
  route by exact operation name, so dotted names such as `highlight.clear` share a port with
  `highlight`.
- **History, overrides and export** run in the panel itself: IndexedDB is on the extension's
  origin, and applying overrides and serialising an export are cheap, pure functions. So they
  add no panel–worker–content operation and no message schema; see
  [Local history](#local-history), [Overrides](#overrides) and [Export](#export).
- **Permissions** are only `activeTab`, `scripting` and `sidePanel`: no host permissions, and
  no content script in the manifest. The history is IndexedDB, which needs no `storage`
  permission. `store-manifest.test.ts` pins the set and `pnpm zip` checks the package against it. The toolbar click grants `activeTab` for
  the current tab, and the grant is lost when the tab navigates to another origin. Browser pages,
  the Chrome Web Store and other extensions' pages can never be scanned. Why the panel isn't opened
  with `openPanelOnActionClick`: see the [`activeTab` spike](docs/spikes/active-tab.md).

## Packages

| Path                 | Role                                                                                                                                                                                        | May use the DOM?                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `packages/schema`    | Shared types and Zod schemas: `defineOperation`, `scanOperation`, the snapshot format (`NodeRecord`), the engine's `PageAnalysis`, history records, overrides, the export, ARIA role tables | no                               |
| `packages/messaging` | Runs operations over a `Transport`: `callOperation`, `handleOperation`, `OperationError`                                                                                                    | no (worker-safe)                 |
| `packages/extractor` | DOM → `Snapshot`: stabilise, pass 1 (structure), pass 2 (styles). Content script and Playwright                                                                                             | yes                              |
| `packages/engine`    | `Snapshot` → `PageAnalysis`: wrapper collapsing, class normalisation, candidates, fingerprints, atoms, clustering, parts, naming, variants, confidence. Worker and Node                     | **never** (no Node APIs either)  |
| `packages/inventory` | `PageAnalysis` + override log → the inventory: re-attachment, rename, hide, merge, split, a component's thumbnail, and the JSON and Markdown exports. Never seen by the engine              | **never** (no Node APIs either)  |
| `packages/storage`   | `AtlasStore`, the local history (thumbnails included), and its IndexedDB implementation: migrations, retention, typed errors                                                                | no (IndexedDB only, worker-safe) |
| `apps/extension`     | WXT + React MV3 extension: `src/entrypoints`, `src/panel` (inventory UI), `src/content` (registry, overlay), `src/engine` (worker), `src/messaging`                                         | yes                              |
| `tools/capture`      | `pnpm capture`: Playwright CLI that injects the extractor bundle and writes `fixtures/pages/<slug>`                                                                                         | —                                |
| `tools/atlas`        | `pnpm atlas`: engine reports and `eval` over fixtures; owns the fixture layout (snapshots, labels, eval corpus, baseline)                                                                   | —                                |
| `tools/eval`         | Pure detection metrics (B-cubed, ARI, cluster matching, split/merge errors, name rate), the baseline and the regression rule                                                                | no (no Node APIs either)         |
| `tools/label`        | `pnpm label`: local labelling tool (Node server + Vite/React app) that reads snapshots and writes `labels.json`                                                                             | the app only                     |

Boundary rules, enforced by tooling:

- Packages import each other only through their root (`@component-atlas/<name>`), never
  `…/src/…`. ESLint's `no-restricted-imports` enforces this.
- Each package's `tsconfig.json` sets its own `lib`. `engine` and `messaging` get `WebWorker`
  (no DOM), and `schema` gets plain ES2022, so DOM use in those packages is a type error. All
  packages extend `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`).

## Snapshot format (v1)

`packages/schema/src/snapshot.ts` is the source of truth; every field is commented there. A
snapshot is `{ meta, nodes }`:

- **`nodes`** is a flat, pre-ordered `NodeRecord[]`: `id` is the index, a parent always precedes
  its children and every subtree is contiguous. Each record has `tag`, `role` (explicit or
  implicit ARIA), raw `classes`, seven kept `attrs` (`type`, `href`, `aria-label`, `data-testid`,
  `name`, and since snapshot version 2 the text attributes `alt` and `title`, collapsed, cut to 40
  characters and dropped when text is redacted), a `rect` in whole document px, a `text` summary (`kind`, `len`, a sample of at most 40
  characters), a `leaf` kind, style-scope ids (`data-v-*`, `_ngcontent-*`, `_nghost-*`, `svelte-*`,
  `sc-*`), and optionally a quantised `style` vector, `hidden` (closed dialog, menu or popover),
  `shadowHost` and `repeatsOmitted`.
- **`meta`** carries `snapshotVersion`, `extractorVersion`, URL, viewport, pixel ratio, document
  size, counts (nodes, visited, styled, omitted, shadow roots), `truncated`, `settled` and
  wall-clock durations per phase.

Captures are deterministic: two extractions of an unchanged page give byte-identical `nodes`.
Any change that alters snapshots bumps `EXTRACTOR_VERSION` (`packages/extractor/src/config.ts`);
a change to the format itself bumps `SNAPSHOT_VERSION`. A change that only adds optional fields
keeps the older versions readable (`READABLE_SNAPSHOT_VERSIONS`), so labelled snapshots, which are
pinned by hash, stay valid; anything else means re-capturing the corpus.

### Extraction rules (v0)

All thresholds live in `packages/extractor/src/config.ts`. In order:

1. **Stabilise.** Wait for a parsed document (`readyState` past `loading`), 500 ms without a new
   resource and 300 ms in which the element count stayed within the range it had already been
   in (churn that swaps elements or changes attributes, as animations do, never ends, so it is
   not waited for), giving up after 5 s (`meta.settled = false`). Extractor 0.2.0; until then it
   waited for `load` and for any mutation to stop, which busy pages never did. A deep scan then scrolls
   one viewport every 400 ms (at most 15 screens, or until the page stops growing), restores the
   scroll position and waits again.
2. **Pass 1, structure.** A `TreeWalker` per tree; each shadow root is walked right after its host,
   before the host's light-DOM children. Skips `script`, `style`, `link`, `meta`, `noscript`,
   `template` and `head`; records `img`, `svg`, `video`, `canvas`, `iframe` and form controls as
   single leaves; drops elements failing `checkVisibility({ checkOpacity, checkVisibilityCSS })`,
   except `display: contents` (kept, with the union of its children's rects) and hidden overlays
   (kept and flagged with their content). Form controls' text and values are never read; password
   fields keep only `type`. A cheap structural hash is computed bottom-up as each subtree closes.
   Siblings past the 200th in a run of identical hashes are counted on the 200th
   (`repeatsOmitted`), not recorded. The walk stops at 60,000 visited elements (`truncated`).
3. **Pass 2, styles.** `getComputedStyle` only for nodes whose hash repeats, landmarks and
   interactive elements: about 25 properties, quantised (spacing to 4 px, radius buckets
   `0 / 1-4 / 5-12 / 13+ / pill`, shadow as present or not, colours exact, weight in hundreds,
   display with flex direction, width relative to the parent, aspect in log₂ steps).

Both passes run in 12 ms slices, yielding with `scheduler.yield()` (a `MessageChannel` tick where
it is missing). The environment-specific parts (clock, yield, shadow-root resolver) are injected
through `ExtractorHost`: the extension resolves closed shadow roots with
`chrome.dom.openOrClosedShadowRoot`, Playwright sees open roots only.

## Develop

Requires Node 22 (`.nvmrc`) and pnpm 12 (`corepack enable` picks up `packageManager`).

```bash
pnpm install
```

```bash
pnpm --filter @component-atlas/extension exec playwright install chromium
```

| Command                                                | What it does                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `pnpm build`                                           | Builds the extension into `apps/extension/.output/chrome-mv3`                                           |
| `pnpm typecheck`                                       | `tsc` for every package                                                                                 |
| `pnpm lint`                                            | ESLint (typescript-eslint `strictTypeChecked`) + Prettier check                                         |
| `pnpm format`                                          | Prettier write                                                                                          |
| `pnpm test`                                            | Vitest unit tests, then the Playwright smoke tests (run `pnpm build` first)                             |
| `pnpm --filter @component-atlas/extension dev`         | WXT dev mode with live reload                                                                           |
| `pnpm capture …`                                       | Captures fixture pages; see [Fixture corpus](#fixture-corpus)                                           |
| `pnpm atlas …`                                         | Engine reports over fixtures; see [Detection](#detection-engine-v2)                                     |
| `pnpm atlas eval`                                      | Detection metrics against labels; see [Evaluation](#evaluation)                                         |
| `pnpm label`                                           | Label review and editing at http://127.0.0.1:5178/; see [Evaluation](#evaluation)                       |
| `pnpm atlas review-items [--write]`                    | Checks the label review's items and the guide rendered from them                                        |
| `pnpm label:apply labels\|names <plan.json>...`        | Applies review plans through a running `pnpm label` server (the AI pass); see [Evaluation](#evaluation) |
| `pnpm atlas select` / `add-component` / `check-labels` | Selector → node ids; validated label edits; label file checks; see [Evaluation](#evaluation)            |
| `pnpm atlas schema [--write]`                          | Checks (rewrites) the export's published JSON Schema; see [Export](#export)                             |
| `pnpm bench`                                           | Scan benchmark against the plan's budgets; see [Performance](#performance)                              |
| `pnpm test:page-errors`                                | Page errors with and without the extension on the 20 corpus pages                                       |
| `pnpm test:alignment`                                  | Overlay alignment on the 20 corpus pages                                                                |
| `pnpm zip`                                             | Builds the store package and checks its manifest and icons; see [Store](#store-package-and-gate-1)      |
| `pnpm icons`                                           | Renders the toolbar and store icons from `apps/extension/assets/icon.svg`                               |
| `pnpm store:screenshots`                               | Builds, then writes the 1280×800 store screenshots; see [Store](#store-package-and-gate-1)              |

Done means `pnpm install`, `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass.

### Tests

- **Unit tests (Vitest)** sit next to the code as `*.test.ts`. They cover the operation and
  snapshot wire formats, the messaging layer's behaviour (progress, typed errors, cancellation,
  disconnects, protocol errors), the extractor's rules (text kinds, scope ids, skip rules, roles,
  attributes, quantisation, the structural hash, time slicing, the pass-1 walk on happy-dom),
  snapshot reassembly in the panel, restricted-page classification, and the capture CLI's
  arguments and corpus file. Engine tests are table-driven specifications of tokens, class
  normalisation, the generated-hash detector, colour parsing, wrapper collapsing and candidate
  rules, plus fast-check properties: content edits never change a shape hash, appending
  siblings identical to a repeated child never changes the parent's, and candidate order never
  changes atoms or ids. Engine v1 adds specifications of Jaccard (with its small-set prior),
  style-signature similarity, atom similarity, MinHash/LSH blocking, the heap, average linkage
  (no chaining, instance weighting, tie order), the parts rule's boundary and confidence, plus
  fast-check properties on random pages of repeated templates: the analysis is deterministic,
  every candidate is in at most one component or part, every part instance sits strictly inside
  an instance of its component, and a merge threshold of 1 reproduces the exact atoms. Engine v2
  adds a specification per naming rule (custom element, ARIA roles, content signatures, test ids,
  class vocabulary, landmark context, class names, geometry, the fallback and their order),
  collision resolution, identifiers, variant derivation and colour words, atomic kinds, frames,
  declared variants, suffix modifiers and named-only form landmarks; and properties: names are
  PascalCase identifiers, no two top-level components share a name, every member atom is in
  exactly one variant, and collisions resolve the same whatever the claims' order.
- **Golden reports** (`tools/atlas/src/golden.test.ts`) run the engine on four corpus pages and
  compare the full component report (member atoms, parts, confidence) with
  `tools/atlas/golden/<slug>.txt`. A change to groupings shows
  up as a reviewable diff; after an intended one, run `pnpm test:unit -u` and review the diff.
- **Eval tests.** Metric specifications on hand-computed examples (perfect, all-merged,
  all-split, a mixed B-cubed and ARI case, noise and missed nodes), matching, split and merge
  errors, the baseline rule, and the labels schema. `tools/atlas/src/eval-run.test.ts` runs the
  harness on the real labelled corpus: the current engine passes the committed baseline, and a
  deliberately broken engine (`shapeHashDepth: 0`) fails the regression rule.
- **Panel, registry and overlay unit tests.** The engine RPC over the in-memory transport (same
  result as a local `analyzeSnapshot`, typed errors, cancellation, reconnecting after a lost
  worker); the worker transport over a real `MessageChannel`; the registry on happy-dom
  (re-resolving re-rendered elements by selector and structural hash, rejecting changed or moved
  ones, shadow roots); `structuralHash` agreeing with the scan for every node; overlay geometry
  (document coordinates, fixed, sticky, fixed inside a transformed ancestor, nested scroll
  containers); the inventory reducer, search, highlight derivation and request coalescing.
- **Overlay tests (Playwright)**, `apps/extension/e2e/overlay.spec.ts`, on
  `e2e/fixtures/overlay.html` (product grid, sticky header, nested scroll containers, fixed
  toolbar, a list that re-renders). A scan lists components with their instance and atom counts,
  folds the product card's image box into the card as a part while its button stays top-level,
  and the detail view shows the part, the member atoms and the confidence. The tests read the
  overlay's boxes through CDP, which sees into
  its closed shadow root, and assert that every box is within 1 px of its element's
  `getBoundingClientRect()` after window scroll, resize and inner-container scroll; that boxes
  follow re-rendered elements and the detail view lists removed ones as no longer on the page;
  that the overlay host is the page's only DOM change and nothing logs an error; and that
  re-measuring 520 outlines on resize takes under 16 ms. Rows show names: the product card is a
  `ProductCard` (category `card`) with two variants, because every sixth card is a recoloured
  `product-card--sale`; selecting that variant in the detail view outlines only the sale cards,
  and selecting it again outlines all 24.
- **Live check (opt-in)**, `e2e/live.spec.ts`: scans five corpus sites, checks that every listed
  component has a unique PascalCase name, checks every outline of their largest components
  against the page script's own measurements after scroll and resize, and prints the names and
  scan timings. It needs the network, so it is not part of `pnpm test`:

  ```bash
  ATLAS_LIVE=1 pnpm --filter @component-atlas/extension exec playwright test live
  ```

- **History, override and export tests.** Storage runs against `fake-indexeddb`: saving and
  listing by page and site, retention per page and by size, eviction order, a scan larger than the
  cap, deleting scans and pruning pages, clearing a site, override logs surviving eviction,
  corrupt records, quota errors (evict and retry, give up with nothing to evict, stop after three
  evictions), the shipped migration's stores and indexes, a two-step migration over existing
  records, a too-new database and a migration list with a gap. The override layer has
  specifications of each override, chains across a rescan, re-attachment by atoms and by
  fingerprint, one-to-one fallback, and every unmatched reason, plus fast-check properties on
  random pages, sessions and rescans: deterministic and pure, idempotent per override, every
  override attached or unmatched, 100% re-attachment by id to an unchanged page, one owner per
  atom with figures recomputed from atoms, and exports that round-trip through their schema byte
  for byte. The exports have golden files (`packages/inventory/src/export/__golden__/`, update
  with `pnpm test:unit -u`). `tools/atlas/src/overrides-corpus.test.ts` renames every component
  of every corpus page, hides every third, and checks that a rescan takes all of them back by id
  and that the export validates.
- **Persistence tests (Playwright)**, `apps/extension/e2e/persistence.spec.ts`: a rename survives
  closing the panel, reopening it (which shows the saved scan, read-only) and rescanning; the JSON
  export downloads, validates against `inventoryExportSchema` and is byte-identical when exported
  again, and the Markdown export downloads; hiding takes a component out of the list until it is
  shown or the hide is undone; and the history lists scans, opens an older one that the unchanged
  page outlines, says a scan no longer matches after the page changed, deletes a scan and clears
  the site.
- **Thumbnail tests.** Specifications of the representative-instance rule (document order,
  obstructions, the edge of the view, the captured area, the partial fallback, gone and too-small
  instances), the crop maths (device pixel ratio, scroll offsets, partial clipping, fitting), the
  rate limiter (order, the window, retrying a rate refusal and nothing else, abort), the "Capture
  all" planner, the capturer over a fake page (one capture per pass with the overlay hidden and
  released, no capture when nothing is in view, `moved`, scrolling top to bottom and back, on
  failure and abort too), the session (coalesced passes, blocking reasons, saving in order, the
  budget note) and Chrome's capture errors; fast-check properties: every crop is whole pixels
  inside the bitmap, a box inside the captured area loses no pixel (boxes built in Chrome's
  1/64 px layout units, as real rects are; a regression test keeps the degenerate box that once
  made it flaky), and the limiter never starts more calls than its rate in any window, retries
  included. Storage tests cover the thumbnail
  store (bytes in the scan's size, replacing an atom's, the per-scan budget, eviction with their
  scan per page, by size, on delete and on clearing a site, corrupt records, quota retries, and
  upgrading a version 1 database). Export tests cover JSON and Markdown with and without
  thumbnails, with golden files for both.
- **Thumbnail E2E**, `apps/extension/e2e/thumbnails.spec.ts`: rows say `tab_hidden` while the
  panel's own tab is in front; with the page in front, the components in view get thumbnails
  without the page scrolling and the rest as the user scrolls; the detail view shows one large
  and one per variant, and clicking it scrolls to the instance; "Capture all" reports progress,
  fills in the rest, restores the scroll position and causes no long task in the panel; the JSON
  export validates without and with thumbnails; a past scan shows its stored thumbnails after the
  panel restarts; and once the tab shows a protected page (`chrome://version`), missing
  thumbnails show a placeholder with the reason.
- **Smoke tests (Playwright)** live in `apps/extension/e2e`. They launch Playwright's Chromium with
  the unpacked build in a persistent profile. Branded Chrome ignores `--load-extension`, so
  Playwright's Chromium is needed. A toolbar click is simulated with CDP
  `Extensions.triggerAction`, so the tests use the real `activeTab` grant. Playwright can't drive
  the side panel, so the tests open `sidepanel.html?tabId=…` in a normal tab. They include a scan of
  the ~5,000-element `fixtures/synthetic/product-grid.html` that fails on any long task (> 50 ms).
- **Extractor tests (Playwright)** live in `tools/capture/e2e`. They inject the same IIFE bundle the
  CLI uses into `fixtures/synthetic` pages and assert the exact snapshot of
  `extractor-basics.html` (shadow roots, hidden dialog and popover, a 250-item run, `display:
contents`, an `<svg>` icon, a password field), that two captures give byte-identical nodes, and
  the performance budget: ~5,000 elements in under 1 s with no long task.

- **Benchmark, page-error and alignment tooling tests (Vitest).** Specifications of the
  benchmark's statistics (nearest-rank p95, the median of odd and even counts), long-task
  attribution (the window, page scripts that fill a task, tasks no script is named for), the
  results file (budgets by size, failures, comparison only on the same recording), page-error
  attribution (baseline runs pooled, the extension's own scripts always blamed, failed requests
  ignored), the store-manifest check, the schema drift check and Ajv over the golden exports.
- **Corpus suites (Playwright, opt-in)** replay the 20 corpus pages from their archives (record
  them first, see [Fixture corpus](#fixture-corpus)). `corpus-errors.spec.ts` scans each page,
  hovers, pins, X-rays, opens the detail view and runs Capture all, recording every window
  scroll, then loads the same page as a baseline in which the extension is installed but never
  clicked (it has no content script, so it touches nothing; a differently launched browser fails
  bot checks such as Cloudflare Turnstile differently), replays the same scrolls at the same
  times (pages react to scrolling: infinite-scroll loaders, lazy ad slots) and keeps it open as
  long. An error only the run with the extension reports (ids and numbers aside), or one naming
  the extension's code, fails, and so does any error in the panel; failed requests, which
  replaying aborts at random, are left out. `corpus-alignment.spec.ts` checks every outline of the four largest
  components, and of components inside the page's main inner scroll container, within 1 px of its
  instance's rect, as first drawn and after a window scroll, a resize and an inner-container
  scroll. Its last test runs by default: inner scroll containers of the synthetic large page.

  ```bash
  pnpm test:page-errors
  ```

  ```bash
  pnpm test:alignment
  ```

  `ATLAS_CORPUS=news-hn,docs-vue pnpm --filter @component-atlas/extension exec playwright test corpus`
  runs both on some pages.

### Load the extension by hand

1. Run `pnpm build`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose
   `apps/extension/.output/chrome-mv3`.
3. Open a normal web page and click the Component Atlas toolbar icon. The side panel opens.
4. Click **Scan page**. The panel lists the page's components; see
   [Inventory and overlay](#inventory-and-overlay).

## Store package and Gate 1

Everything for the Chrome Web Store submission and the plan's Gate 1 is in the repository except
what only the publisher can do ([`docs/store-listing.md`](docs/store-listing.md), "Ready to
submit").

- **Package.** `pnpm zip` writes `apps/extension/.output/component-atlas-<version>-chrome.zip`
  and checks its manifest (`apps/extension/scripts/store-manifest.ts`): exactly `activeTab`,
  `scripting` and `sidePanel`, no host or optional permissions, no content scripts, every
  icon it names in the package as a PNG of its declared size, and the version in
  `apps/extension/package.json` (0.1.0), in a form Chrome accepts. It checks that version's
  package, so older ones left in `.output/` do not get in the way.
- **Icons.** `apps/extension/assets/icon.svg` is the one source, a placeholder: four tiles, three
  alike and one outlined, on an 8-unit grid that is one pixel at 16 px. `pnpm icons` renders it
  with Playwright's Chromium to `apps/extension/public/icon/{16,32,48,128}.png` (committed, so
  the build needs no browser); the manifest uses them for `icons` and the toolbar action. To
  replace it, edit the SVG and run `pnpm icons` again.
- **Screenshots.** `pnpm store:screenshots` (`apps/extension/e2e/store/screenshots.ts`) builds,
  scans the generated storefront `fixtures/synthetic/large-page.html` with the E2E harness, and
  writes three 1280×800 PNGs, the page beside the panel, to the git-ignored
  `apps/extension/.output/store-screenshots/`: the inventory after a scan, a component
  highlighted on the page, and the detail view.
- **Gate 1 users.** [`docs/gate-1-validation.md`](docs/gate-1-validation.md), with its one-page
  [tester handout](docs/gate-1-tester-handout.md), is the kit for
  "6 of 10 users would use it weekly": installing the unpacked build, a 15-minute session on the
  tester's own sites, a neutral questionnaire and a results table. It adds no telemetry; the
  corrections per page are read off the panel's override count. `pnpm atlas eval` prints an offline estimate of
  that count on the AI-reviewed labels ("Corrections per page (offline Gate 1 estimate)"), which
  is not the Gate 1 measurement.

## Inventory and overlay

The panel lists the top-level components, most instances first, in a virtualised list. Each row
shows the component's colour, its thumbnail, its name (the structure descriptor on hover), its category, a
landmark badge, the number of variants (their labels on hover), the number of member atoms and
the instance count. Every highlight covers all of a component's instances, whichever atom each
belongs to. The summary line
above the list gives the counts and the scan's timings (extract in the page + transfer + analyse
in the worker); it unfolds to the snapshot's statistics.

**Unnamed shapes.** Some components the engine finds are both below High and named only from
their structure (`Block`, `LargeBlock`, `ListItem`), because nothing on the page says what they
are. The main list leaves them out; a collapsed **Unnamed shapes** group under it holds them, with
their count. Click the group to list them, or search: a search always reaches them. Nothing is
removed. They keep their colour, X-ray outlines them once they are listed, and they stay in the
exports and in the merge picker. Editing one (a rename, a merge into it, a split) moves it to the
main list: the user has judged it. The rule is one function, `listSection` in
`packages/inventory/src/list-section.ts`, which the eval's corrections estimate calls too. On the
tuning pages (engine 0.11.0) such components were 30 that no label covers against 12 that one
does. For every other Medium component the ratio was 59 against 106.

| Input                               | Effect                                                          |
| ----------------------------------- | --------------------------------------------------------------- |
| hover a row                         | transient dashed outline on every instance                      |
| click a row, or `h`                 | pins the highlight: solid outlines with numbered badges         |
| `›` on a row, double-click, `Enter` | detail view (pins the component): see below                     |
| click an instance or a thumbnail    | scrolls the page to it and pulses its outline                   |
| **X-ray**, or `x`                   | outlines every listed component at once, each in its own colour |
| `/`                                 | search name, category, descriptor, tag, role, classes, scopes   |
| `j` / `k`                           | move the cursor                                                 |
| `Esc`                               | close the detail view and clear the hover and pinned highlights |

The detail view shows the thumbnail, large, then the name with a "why this name" line (the evidence, the rule and its
strength, and the qualifier when the bare name was taken), the structure descriptor, the
category, the root, the confidence band (its inputs on hover; for a Medium component, what keeps
it out of High: its score, its name or both, by the engine's `highShortfall`), the medoid's coarse style, the
variants with their own thumbnails (click one to outline only its instances on the page, click it again for all), the
parts with their names (instances, the share of the component's instances that contain each, and
any outside them), the member atoms (the medoid first) and the instances with their positions.
With the live scan shown, the detail view also renames the component, marks it "not a
component", merges another into it, and splits a variant or an atom off it; see
[Overrides](#overrides).

The panel suggests a rescan once 5% of the scanned nodes have changed, and says so when the page
navigates or reloads. Thresholds and names live in `apps/extension/src/config.ts`.

- **Element registry** (`src/content/registry`). The page script keeps a `WeakRef` per node, so
  it never keeps a removed subtree alive. When one is gone or detached, which SPAs do all the
  time, the node is re-resolved from its stored selector: child-index steps from the nearest
  ancestor still on the page (CSS selectors cannot cross shadow roots, these can). The element
  found is accepted only if `structuralHash()` (the scan's own hash, recomputed for one subtree)
  matches; otherwise the node is missing and the panel shows "instance no longer on page".
- **Overlay** (`src/content/overlay`). One `<component-atlas-overlay>` under `<html>` with a
  closed shadow root, `!important` inline host styles, a constructed stylesheet (not subject to
  page CSP) and `pointer-events: none`. Boxes sit in a document-coordinate layer, so window
  scrolling costs nothing; fixed elements go in a viewport layer for the same reason. Boxes are
  re-measured at most once per frame: all of them on resize, mutation or layout change, only
  sticky ones on window scroll, only a container's descendants when it scrolls. Each pass reads
  every rect before writing any style and records a `component-atlas:overlay-measure` User Timing
  measure. The overlay listens to nothing while it has no boxes, and is removed when the last
  panel disconnects. Known limit: it draws under the browser's top layer (modal dialogs,
  popovers).

## Local history

Every finished scan is saved in IndexedDB on the extension's origin (`packages/storage`). It is
not `chrome.storage`: a page's analysis is 56 KB (median) to 186 KB on the corpus, too much for
it. The panel talks to the `AtlasStore` interface only, so a server-backed store can replace
IndexedDB in the platform phase without the panel changing.

- **Records** (`packages/schema/src/history.ts`, the plan's §7 scaled down): a **page** (its
  normalised URL, origin + path, with query and fragment dropped, so no query string is ever
  stored), a **scan** (time, engine and extractor versions, a hash of the scan options and engine
  settings, a hash of the snapshot's nodes, the counts, snapshot statistics and timings, its size)
  and the scan's **analysis**, stored apart so listing history never loads one, and its
  **thumbnails** (see [Thumbnails](#thumbnails)). A **site** is an
  origin; it has no record of its own yet. Snapshot nodes are not kept: they hold text samples,
  and the analysis is what the inventory needs.
- **Schema versions.** `MIGRATIONS` in `packages/storage/src/idb/migrations.ts` builds the
  database: each migration runs once, in order, in the upgrade transaction. A change to a store,
  an index or a stored record's shape is a new migration at the end. A database newer than the
  build reports `version_too_new`. Every record is checked against its Zod schema when it is
  read; one that no longer fits is reported as `corrupt_record`, never handed to the UI.
  Migration 2 adds the `thumbnails` store, keyed by `[scanId, atomId]`, so a scan's thumbnails are
  one key range; existing records need no change.
- **Retention** (`HISTORY_RETENTION` in `apps/extension/src/config.ts`): the latest 20 scans per
  page (the plan's FR-10 number), and at most 100 MB in all, thumbnails included: a scan's size
  is its record, its analysis and its thumbnails' bytes, so saving thumbnails can evict old scans
  as saving a scan can. Beyond either limit, the oldest scans go first, with their thumbnails,
  possibly of other pages; the scan just saved, or just given thumbnails, never does. A scan's
  thumbnails may take at most 2 MB (`maxThumbnailBytesPerScan`); beyond it they are shown but not
  saved, and the panel says so. A page record goes once it has neither scans nor overrides.
  Overrides are never evicted.
- **Errors** are typed (`StorageError`: `quota_exceeded`, `too_large`, `not_found`,
  `corrupt_record`, `version_too_new`, `blocked`, `unavailable`). On a full disk a save evicts the
  oldest scan and retries, at most three times, then fails with `quota_exceeded`. The panel shows
  every storage failure in a notice above the inventory and keeps the scan on screen.

The **History** button lists the saved scans of the current page and of the rest of its site.
**Open** shows a scan of this page read-only, with a notice. Its instances can be outlined only
while the panel's live scan has the same snapshot hash: extraction is deterministic, so the node
ids are then the same, and the live page outlines them. Otherwise the notice says so, and
instances read "not on the live page". **Delete** removes one scan; **Clear site data** removes
every scan and override of the site, after a confirmation. A panel reopened on a page it scanned
before shows the latest saved scan until the next scan.

## Overrides

The user's corrections are an override log per page (`packages/schema/src/overrides.ts`):
**rename**, **hide** ("not a component"), **merge** one component into another, and **split** a
variant or an atom off a component. They are a separate layer: `applyOverrides(analysis, log)` in
`packages/inventory` applies them on top of the engine's output. It is pure and deterministic,
and the engine never sees an override. Overrides apply in log order, each to what the ones before
it left, and each reports one outcome: attached (and how) or unmatched (and why).

**Re-attachment.** An override keeps a ref to its component: its id (the medoid atom's id, which
derives from the atom's shape hash and style signature), its member atom ids, the shape hashes of
those atoms, its root and class tokens, and its name. On a rescan the ref resolves in tiers
(`packages/inventory/src/resolve.ts`, thresholds in `config.ts`):

1. **id**: the component with the same id. On an unchanged page every override attaches here;
   a corpus test checks this on all 20 pages.
2. **atoms**: member-atom Jaccard ≥ 0.5, for when clustering regrouped atoms and the medoid moved.
3. **fingerprint**: the same root tag and role, and a score ≥ 0.75 from shape-hash Jaccard (0.7)
   and class-token Jaccard (0.3, left out when either side has none), for when a style change
   gave every atom a new id.

The fallback tiers are one to one: two refs never fall back onto the same component. A ref
resolves once per application, so later overrides on it mean the same component. An override that
finds nothing is listed as **unmatched** in the overrides bar with its reason (`target_missing`,
`source_missing`, `atoms_missing`, `split_invalid`, `name_taken`), and can be removed there. It is
never dropped silently.

**Semantics.** A rename must be a free PascalCase name (`product card` → `ProductCard`). A merge
keeps the target's id, name, medoid, category and confidence. The merged-in default variant takes
its old component's name as its label. A split takes the chosen atoms into a new component whose
id is its most frequent atom's, named after the component and the variant (`ButtonDanger`). The
medoid always stays, and so does at least one atom. A split-off component has no parts: which parts
sit in which instances needs the page tree. Figures (instances, counts, variants) are always
recomputed from member atoms. Applying is idempotent per override: an override id seen before in
the log changes nothing. An override whose result already holds (a hide of a hidden component, a
merge or split already made) attaches as a no-op.

**In the panel.** Edited rows carry an `edited` badge, and the detail view says "Renamed by you;
it was ProductCard", "Merged in by you: …" or "Split off … by you". Hidden components leave the
list (and exports) until the **Hidden** toggle shows them; **Show again** removes the hide. The
overrides bar counts the page's overrides, lists unmatched ones, and has **Undo** for the last
one. Overrides apply to saved scans too, but a saved scan is read-only.

## Export

**JSON** and **Markdown** in the inventory bar download what the panel shows, overrides applied,
through a Blob URL and an anchor click, so no `downloads` permission is needed. Files are named
after the page and the scan's time: `component-atlas-shop.example.com-shoes-20261129T101500Z.json`.

- **JSON** follows `inventoryExportSchema` in `packages/schema/src/export.ts`:
  `"schema": "component-atlas/inventory"`, `"schemaVersion": 2`, then the page (origin and path,
  viewport), the scan (id, time, engine and extractor versions, settings hash, element count,
  truncation), override counts, whether thumbnails are included, the visible components and the
  hidden ones' ids and names. Each
  component has its id, name, where the name came from (`engine`, `user` or `split`) with the
  engine's evidence, category, confidence, instance count, structure, root, style signature, class
  tokens, scope ids, member atoms, variants, parts and the user's edits, and, only when the user
  ticks **Thumbnails** before exporting, its `thumbnail`: a `data:image/webp;base64,…` URI with its
  size, or null when none was captured. Off by default: images make the file many times larger,
  and they show page content. Schemas are strict: a field the version does not define fails
  validation. A breaking change bumps `schemaVersion`; version 2 added the thumbnails.
- **Published JSON Schema.** [`schemas/inventory-v2.schema.json`](schemas/inventory-v2.schema.json)
  (draft 2020-12, `$id` `urn:component-atlas:inventory:v2`) is what consumers outside this
  repository validate exports with. It is generated from `inventoryExportSchema` by Zod's own
  converter (`inventoryExportJsonSchema()` in `packages/schema`), never edited by hand:
  `pnpm atlas schema --write` rewrites it, `pnpm atlas schema` exits 1 when it drifted, and a unit
  test fails on any byte of drift. The golden exports (with and without thumbnails), and the files
  the E2E tests download from the panel, validate against it with Ajv. A new `schemaVersion`
  publishes a new file beside the old one. (The plan calls the format `component-atlas/v1`; it
  shipped as `component-atlas/inventory` version 2, so that is the published version.)
- **Markdown** is rendered from the JSON document: a table per category (name, instances,
  variants, confidence), then a section per component (category, name source, structure, style,
  variants, parts, edits, and the thumbnail inline when the export includes them), then the
  hidden ones.
- **Deterministic.** The same scan, overrides and thumbnails give byte-identical files: the
  timestamp is the scan's, never the export's, key order is fixed and numbers use a fixed locale.
- **Privacy.** An export holds what the inventory needs and no more page content: no text
  samples, no node ids or rects, no URL query or fragment. What it does hold from the page is
  structural: tag names, class tokens, `data-testid` values and naming signals built from them,
  plus the thumbnails, which are pictures of the page, only when the user asks for them.

## Thumbnails

Every component, and every variant, gets a thumbnail: a crop of one representative instance out
of a capture of the visible tab. They need no permission beyond `activeTab`:
`chrome.tabs.captureVisibleTab` works on the tab the toolbar click granted, for as long as the
grant lasts. Tunables are in `apps/extension/src/config.ts` (`THUMBNAIL_*`, `CAPTURE_*`).

- **Which instance** (`panel/thumbnails/representative.ts`). Among a variant's first 12
  instances, in document order: the first that is at least 8 px on each side, in view, not
  clipped by an overflow ancestor (an inner scroll container), not covered by another element
  (hit-tested at five points; a sticky header, a dialog), visible (`visibility`, `opacity`), and
  wholly inside the captured area. Only when no instance could ever fit the viewport is the
  in-view part of the first otherwise good one taken, marked partial. The page measures; the
  panel decides. A component shows its first member atom's thumbnail, medoid first; a variant,
  its own. Thumbnails belong to atoms, so renames, merges and splits keep them right.
- **When.** Without scrolling the user's page: right after the scan, whenever scrolling or
  resizing has been quiet for 400 ms (`viewport.changed`), and when the scanned tab is shown
  again. One capture per pass covers everything in view; with nothing new in view, no capture is
  made. **Capture all** scrolls the page top to bottom to each component still missing, placing
  it a quarter down the viewport (below a typical sticky header), captures at each stop, shows
  its progress, and scrolls back to where the user was, also when it fails or is stopped. A fixed
  element in view is never scrolled for; one out of view costs one stop. A target still not
  capturable at its own stop is reported, not retried. When a Capture all captures none of what
  it set out to (a dialog over the page, say), the panel says so, with what was in the way of most
  of them: covered (close the dialog) or clipped (scroll the box they are in); a partial shortfall
  is left to the placeholders' tooltips (`capture-all-report.ts`).
- **How** (`capturer.ts`). The page hides the overlay under a lease (`visibility: hidden`, back
  on its own after 3 s if the panel goes away) and answers once a frame without it has been
  painted, with the scroll offsets: if they moved since measuring, the capture is dropped and the
  next pass measures again. The panel captures (JPEG 92), decodes with `createImageBitmap`, and
  for each crop draws the device pixels of the instance (CSS px × `devicePixelRatio`, clipped to
  the bitmap) onto an `OffscreenCanvas` at most 320 px on the longer side, and encodes WebP at
  quality 0.8 with `convertToBlob`. Decoding and encoding run off the main thread; nothing is
  drawn or encoded in the page. A thumbnail is about 1 to 8 KB.
- **Rate.** Chrome allows two captures a second per extension
  (`MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`). `RateLimiter` runs captures one at a time and
  starts at most two in any second; a capture Chrome still refuses for its rate is retried up to
  three times.
- **Placeholders.** A slot never stays empty: it shows the image or a hatched placeholder whose
  tooltip (and `data-reason`) says why: `pending` (not in view yet: scroll, or Capture all),
  `not_on_page`, `not_visible` (too small, clipped, covered or invisible, even after Capture
  all), `tab_hidden` (the scanned tab is not the one showing), `no_access` (Chrome refused: a
  protected page, or the `activeTab` grant ended), `page_gone` (navigated or reloaded),
  `failed`, and, on a saved scan, `not_captured`.
- **Stored** with the scan (`AtlasStore.saveThumbnails`, after the scan itself is saved): a past
  scan shows its thumbnails and captures nothing. Their bytes count toward the history's size cap
  and a 2 MB budget per scan; see [Local history](#local-history).
- **Privacy.** Thumbnails are pictures of the page, so they may show anything it showed. They
  stay in the extension's IndexedDB on this device and are never sent anywhere. They are deleted
  with their scan (by **Delete**, by retention, or with **Clear site data**), and they leave the
  browser only in an export the user makes with **Thumbnails** ticked.
- **Known limits.** A capture shows what the browser painted, so an instance under a cover that
  takes no pointer events (missed by the hit test), or inside a shadow root scrolled on its own,
  may come out partly hidden. Content that only loads well after scrolling may show unloaded in a
  Capture all stop. In Playwright's headless Chromium the emulated viewport is larger than what
  is captured, so the captured area is clipped to the bitmap rather than assumed to be the viewport.

## Performance

The plan's budgets (§10): a 5,000-element page scans in under 2 s and a 20,000-element page in
under 6 s (median of 5 runs on the reference laptop), with no scan-induced main-thread task over
50 ms.

```bash
pnpm bench [--runs 5] [--only synthetic|corpus|<id>,...] [--label <machine>] [--update-reference]
```

builds the extension and scans each page 5 times the way a user does (toolbar click, panel in a
window of its own so the page stays visible, **Scan page**), in Playwright's Chromium with the
unpacked build. Pages: `fixtures/synthetic/large-page.html?elements=5000` and `=20000`
(storefront and admin sections built by a seeded PRNG, so a size always gives the same DOM) and
the 20 corpus pages replayed from their archives. Times come from the panel's own User Timing
measures (`src/panel/scan-timeline.ts`): `component-atlas:scan`, from the click to the inventory's
first painted frame, with `:collect`, `:analyse` and `:render`, and the extractor's phases in its
`detail`. Long tasks come from `longtask` observers on the page and in the panel, limited to the
scan's window; on the page, a task Long Animation Frame entries attribute to the page's own
scripts is the page's, any other is the scan's. The run is written to `fixtures/bench/latest.json`
(versioned, with the machine, the revision and each archive's SHA-256) and compared with the
committed `fixtures/bench/reference.json`; it exits 1 when a page misses its budget. A page's
budget is chosen by its size; generated pages by the size they were built to.

Task 10 found and fixed two causes:

- **Panel tasks grew with the page.** The panel validated, structured-cloned and stringified the
  whole snapshot in single tasks: posting it to the worker (about 110 ms at 20,000 elements) and
  hashing it for the history (86 ms). The panel now relays each chunk to the worker as it arrives
  (`snapshot.chunk`), the worker reassembles it and computes the hash and statistics, and chunks
  are 1,000 nodes. On the 20,000-element page the longest panel task went from 188 ms to none
  over 50 ms (5,000: 62 ms to none), and the scan from 1.41 s to 1.19 s.
- **Busy pages waited 5 s to settle.** Stabilisation required `load`, which never fires on pages
  with a request that never finishes, and a DOM with no mutation for 300 ms, which an animated
  page never has. It now needs a parsed document and an element count that has stopped growing
  or shrinking (`PopulationTracker` in `packages/extractor/src/stabilise.ts`). Allbirds, Stripe,
  Tailwind, TechCrunch and NPR went from 5.2 s to about 0.5 s, with the same snapshots.

Reference run (Apple M4, 10 cores, 16 GB, Chromium 159; median ms of 5 runs, and the longest
scan-attributable task over all runs):

| page                | elements | median |   p95 | budget | settle | walk + styles | transfer | analyse | render | page task | panel task |
| ------------------- | -------: | -----: | ----: | -----: | -----: | ------------: | -------: | ------: | -----: | --------: | ---------: |
| synthetic-5k        |    5,056 |    682 |   724 |  2,000 |    415 |            83 |      118 |      56 |      9 |         0 |          0 |
| synthetic-20k       |   20,045 |  1,187 | 1,207 |  6,000 |    414 |           252 |      349 |     166 |      7 |         0 |          0 |
| shop-books-toscrape |      542 |    398 |   425 |  2,000 |    311 |            18 |       32 |      21 |     13 |         0 |          0 |
| shop-scrapeme-woo   |      392 |    375 |   436 |  2,000 |    310 |            13 |       26 |      21 |      5 |         0 |          0 |
| shop-allbirds       |    4,351 |    482 |   515 |  2,000 |    309 |            51 |       78 |      37 |      8 |         0 |          0 |
| shop-gymshark       |    5,603 |    565 |   566 |  6,000 |    341 |            65 |       98 |      49 |     10 |         0 |          0 |
| saas-linear         |    4,869 |    471 |   489 |  2,000 |    310 |            29 |       76 |      46 |      7 |         0 |          0 |
| saas-stripe         |    3,059 |    465 |   468 |  2,000 |    309 |            35 |       66 |      40 |     10 |         0 |          0 |
| saas-tailwindcss    |    2,432 |    493 |   521 |  2,000 |    310 |            41 |       72 |      63 |      6 |         0 |          0 |
| saas-nuxt           |    1,350 |    449 |   489 |  2,000 |    310 |            31 |       62 |      38 |     11 |         0 |          0 |
| docs-vue            |    1,243 |    409 |   448 |  2,000 |    309 |            24 |       38 |      26 |      7 |         0 |          0 |
| docs-angular        |      936 |    400 |   458 |  2,000 |    309 |            20 |       36 |      28 |     12 |         0 |          0 |
| docs-python         |    7,340 |    673 |   707 |  6,000 |    311 |           107 |      160 |      84 |      6 |         0 |          0 |
| docs-svelte         |      584 |    375 |   435 |  2,000 |    309 |            13 |       27 |      20 |      4 |         0 |          0 |
| news-hn             |      784 |    414 |   442 |  2,000 |    311 |            21 |       42 |      21 |      3 |         0 |          0 |
| news-techcrunch     |    1,973 |    466 |   507 |  2,000 |    311 |            41 |       60 |      36 |     12 |         0 |          0 |
| news-bbc            |    1,459 |    581 |   584 |  2,000 |    462 |            27 |       55 |      29 |     10 |         0 |          0 |
| news-npr            |    5,478 |    451 |   488 |  6,000 |    310 |            38 |       66 |      32 |     13 |         0 |          0 |
| dash-adminlte       |    1,343 |    408 |   455 |  2,000 |    312 |            23 |       37 |      28 |     10 |         0 |          0 |
| dash-vuestic        |      453 |    397 |   412 |  2,000 |    308 |            18 |       33 |      25 |     13 |         0 |          0 |
| dash-shadcn         |    1,263 |    400 |   440 |  2,000 |    312 |            15 |       36 |      28 |     12 |         0 |          0 |
| dash-mui            |    2,293 |    431 |   471 |  2,000 |    310 |            29 |       52 |      32 |     15 |         0 |          0 |

Every page is within its budget, and no scan made a task over 50 ms on the page or in the panel.
The settle time is the extractor's stability wait: about 310 ms on a quiet page.

## Detection engine (v2)

`analyzeSnapshot(snapshot, { settings })` in `packages/engine` is pure and deterministic: the
same snapshot and settings give the same `PageAnalysis` (`packages/schema/src/analysis.ts`),
timings aside. Thresholds live in `packages/engine/src/config.ts` (`EngineSettings` is what the
eval harness sweeps); the stages are exported for it too. In order (plan §6.2–6.8):

1. **Index and collapse wrappers.** The node list is checked (ids, pre-order) and indexed. A node
   with one element child, the same rect within 1 px, no box styling, no role, no text and a
   non-custom tag collapses into its child.
2. **Select candidates** (`src/candidates`). Visible, at least 64 px², at most 400 elements
   (unless a landmark; the `main` content area is not one here, since it holds the components
   rather than being one), not plain text, and meaningful: box styling, interactive (links only when
   laid out as a box), semantic, two or more parts, a custom element, or (since 0.7) declared a
   control or indicator by the author (`src/fingerprint/declared-kind.ts`: a class token or test
   id whose head word, past `root`/`styled`/`el`/`component`, is button, btn, toggle, switch,
   checkbox, radio, badge, tag, chip or pill; `MetaDataTagStyled` is a tag, `tags` and
   `button-wrapper` are not). Parts leave out words: a child with text that is inline phrasing in
   a text holder (`p`, `pre`, `dt`, a heading, `figcaption`) or read as typography
   (`src/candidates/text-content.ts`), so a span of two emphasised words is text, not a group.
   Rejections are counted by reason. Since 0.4 some meaningful-looking nodes are typography or someone else's
   slot, and are rejected too:
   - **Plain text** (`src/candidates/text-flow.ts`): a phrasing element laid out inline among a
     sentence's words (inline code, a cross-reference; unpainted, any text beside it; painted, at
     least 32 characters, so a painted count beside "Inbox" stays a badge); a paragraph of
     phrasing only, unless painted (a callout); a definition term; a link that is a heading's,
     paragraph's or text span's whole content (a card's headline link); and (since 0.8) one line of
     words, an unpainted generic block holding only inline phrasing and line breaks (a code
     editor's `div.cm-line`, whose padding is its indent). A declared control or indicator is never
     plain text: a category tag drawn as an unboxed link is a tag. Nor (since 0.13) is a link in a
     run of links: three or more on one line with at most 3 characters between each pair
     (`new | past | comments`), a navigation set as text (`isInLinkRun`).
   - **Not meaningful:** an empty painted box with no text, image or input (a divider, a chart
     bar), unless its background is an image or its author names it an indicator (a `badge`
     status dot; since 0.8); a lone image, graphic or chart with nothing to click, drawn by an
     element or a CSS background (round ones are avatars and stay); since 0.8, an icon tile, a
     painted box around one icon with no text, where the pointer does not start (`graphics.ts`); a
     table cell, unless it has a pointer cursor (the row is the component); and the face of a
     control, the only child filling a button or styled link.
3. **Fingerprint.** Token `tag|role|layout|leaf`; a 64-bit Merkle shape hash at depth 3 with
   runs of equal siblings folded once (`li+`); path shingles to depth 4; a readable coarse style
   signature (`bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`, colours parsed from
   `rgb`/`lab`/`oklab`/`oklch`); a structure descriptor (`article(img, div(h3, span[price]), button)`);
   normalised classes (CSS Modules, BEM, styled-components, scopes, utilities, hashes); the parent's
   label; and its atomic kind (`src/fingerprint/atomic.ts`), what the parts rule never folds:
   a `control` (a button, input, tab, or a link drawn as a visible box), an `icon-control` (a
   control whose only content is one icon of at most 48 px: the vote arrow, a close ×; since 0.7
   also a boxed icon where the pointer cursor starts, with no role: a custom checkbox drawn as a
   `span`), a `badge` (at most 32 px tall, rounded and painted, 1–16 characters in its own text or
   in unpainted text labels inside it, as a chip holds its words in a `span`) or a `rating` (three
   or more identical icons and no text). A declared control or indicator is a `control` (or
   `icon-control`) or a `badge` whatever it looks like. Since 0.7 each candidate also records its
   arrangement (`src/fingerprint/arrangement.ts`), read from rects: the flow of its children
   (`row`, `column`, `grid`) and where its largest image (at least 10% of the box) sits (`top`,
   `bottom`, `start`, `end`, `behind` the text, or `none`). Bootstrap-style modifiers fold into their block when
   classes are normalised: `btn btn-primary` is the token `btn` with the modifier `primary`.
   A `form` or `region` is a landmark only with an `aria-label`, as ARIA has it; the extractor
   gives every `<form>` the role.
4. **Exact atoms.** Group by shape hash and style signature, singletons included. Ids derive from
   the key; atoms sort by instance count, then key.
5. **Cluster** (`src/similarity`, `src/clustering`, `src/components/cluster-atoms.ts`). Each atom
   is profiled by its most common shingle set and the class tokens all its members share.
   - **Similarity** is the weighted mean of four signals (weights `structureWeight` 0.45,
     `styleWeight` 0.30, `classWeight` 0.15, `arrangementWeight` 0.30 since 0.7; a signal one
     side lacks is left out and the rest re-normalise). Arrangement is the share of the facts
     either atom's most common arrangement shows (a flow, an image) on which both agree: two card
     layouts built from the same parts, told apart by the site only by a layout modifier, differ in
     where the image sits. Structure is Jaccard over the shingles below the root, which matching roots
     share by construction, with a prior of 1 added to the union so that one shared path of one
     scores 0.5, not 1. Style compares the signatures field by field: colours by CIE76 ΔE (1 up to
     2, 0 from 25), radius and font size by bucket distance, the rest by equality. Roots of a
     different tag or role score 0, and two distinct atoms never score a full 1.
   - **Declared variants.** Atoms with the same shape hash, or where one adds parts to the
     other (every path of the smaller, at least 3, is in the larger: a card with and without its
     badge), whose roots share a class token and
     whose styles differ only in background, text colour or opacity score at least
     `declaredVariantSimilarity` (0.9): the author named them one component, and colour is
     the variant axis (`btn btn-primary` and `btn btn-success`, `badge-danger` and
     `badge-info`, a muted calendar `day`). Without it a colour change outweighed everything
     on small atoms, and every badge colour was its own component. Such pairs are proposed
     through (shape, token) and (root tag and role, token) buckets next to LSH; a bucket of more
     than 32 atoms is too generic and skipped. Since 0.13 a control drawn as a box is one
     control whatever element carries it (`areOneControl`): `a.btn` and `button.btn` with exactly
     the same class names and only the skin apart are declared variants despite the tag gate.
   - **Blocking.** MinHash over the full shingle sets (64 seeded permutations) and LSH with 16
     bands of 4 rows propose the pairs to score; nothing compares all pairs.
   - **Linkage.** Pairs scoring at least `edgeThreshold` (0.65) become edges; instance-weighted
     average linkage, with missing edges as 0, merges while the average is at least
     `mergeThreshold` (0.85). Each cluster is a component; its medoid (the member most similar
     to the rest) gives it its id, descriptor and style. At 1 the components are the exact atoms.
6. **Keep and fold parts** (`src/components/parts.ts`). Clusters with two or more instances, or a
   landmark, are kept. A kept cluster X folds into Y as a part when at least `partContainment`
   (0.8) of X's instances sit inside Y's instances and at least that share of them are the only X
   in their Y. Parts of parts fold into the top-level ancestor. A landmark folds only into a
   landmark around it (the header's navigation, the table of contents' list in its aside); listing
   both would report the header twice. What stays top-level, and is
   tested as the boundary: other landmarks; X that also appears outside Y (standalone reuse); several
   X per Y (list items); a framed X, all Y holds while X is the unit and Y is not (X drawn as a
   box in an unboxed Y that is neither a list item nor a control, a control drawn as a box
   inside a control, or an `article`, `figure` or custom element in a generic Y); and atomic
   units, unless the unit is all Y holds (the link filling a nav `li`, which is one unit with
   it). Each part records its coverage (the share of Y's instances that contain it) and how many
   of its instances fell outside.

   **Frames** (`src/components/frames.ts`) are dropped before parts: a Y whose instances (at
   least `partContainment` of them) hold nothing but a framed X is the same thing on screen as
   X, so only X is listed (the unstyled grid `li` around each product `article`, an unnamed form
   around a lone button). A landmark, an interactive host (the link around a story card) and a
   list item around a mere box (a nav link with a background) are never frames.
   `counts.frames` says how many were dropped.

7. **Name and categorise** (`src/naming`), plan §6.9; see [Naming](#naming-and-categories).
8. **Variants** (`src/variants`), plan §6.7; see [Variants](#variants).
9. **Confidence** (`src/components/confidence.ts`), plan §6.8, weights in `CONFIDENCE_WEIGHTS`:
   0.10 cohesion (instance-weighted similarity of the member atoms to the medoid) + 0.20 support
   (min(1, log₂(n + 1) / 3)) + 0.20 separation (1 − the medoid's highest similarity to a blocking
   neighbour's medoid) + 0.15 semantic + 0.10 consistency (the larger share of instances under the
   most common parent label or style scope) + 0.25 standalone. Semantic is the naming rule's
   strength (1 strong, 0.5 weak, 0 the structural fallback) times how much the name is the
   component's own: 1 when no more trusted or frequent component claimed it, 0.5 when evidence told
   them apart (`FooterButton`), 0 when only a number did (`Card2`), which is what a fragment split
   off a larger component looks like. Standalone (`src/components/standalone.ts`) is the share of
   instances that are not alone in the nearest instance of another top-level component: the image
   header of every issue card, the meta line of every story card. Landmarks and atomic units are
   exempt (they are reused on their own wherever they sit); several instances in one host are
   list items. Cohesion had 0.35 in the plan's priors, but clusters merge only above
   `mergeThreshold`, so nearly every component scores 0.95–1 and it told nothing apart. The
   source-evidence override waits for Phase 3. Bands: high ≥ 0.80, medium ≥ 0.60, low below.
   High also needs a strong name of the component's own (semantic 1, `CONFIDENCE_HIGH_MIN_SEMANTIC`):
   a score of 0.80 or more under a guessed, structural or qualified name bands Medium, never Low.
10. **Confidence cut.** Components below `minConfidence` (0.6, the Medium band's floor) are left
    out with their parts and atoms, after names are settled, so a cut never renames the
    components it keeps. On the draft labels 1 of the 24 pages' 121 Low components matched a
    labelled one. Set it to 0 to list every component.

`PageAnalysis` (engine `0.8.0`) lists the top-level `components` (name, name evidence, category,
variants, member atom ids, instances, parts with their names, confidence) and the member
`atoms`, each pointing at its component. Counts give atoms, clusters, components, parts and
frames. The output is deterministic: names, collisions and variants depend on the snapshot
alone, never on input order.

### Naming and categories

Every component gets a PascalCase identifier (`ProductCard`), a category from the labelling
vocabulary (`layout`, `navigation`, `card`, `list-item`, `control`, `form`, `media`,
`indicator`, `content`, `other`) and the evidence for both. `NAMING_RULES` in
`src/naming/rules.ts` is an ordered list; each rule reads a `NamingSubject` (the medoid's first
instance, class tokens all members share, test ids, the atomic kind, the landmark around most
instances, content counts, the page size) and returns a name, a category and a few words of
evidence, or nothing. The first answer wins:

| #   | rule             | strength | reads                                                                    | e.g.                                  |
| --- | ---------------- | -------- | ------------------------------------------------------------------------ | ------------------------------------- |
| 1   | `custom-element` | strong   | the tag of a custom element                                              | `<product-card>` → ProductCard        |
| 2   | `content`        | strong   | a list item or link showing one wide graphic and no text                 | a customer logo wall → Logo           |
| 3   | `text`           | strong   | the label the instances agree on (see below)                             | "Add to bag" → AddToCartButton        |
| 4   | `aria`           | strong   | landmark and widget roles; a navigation's label, class or placement      | Header, Breadcrumb, TableRow, Navbar  |
| 5   | `content`        | strong   | content signatures and atomic kinds                                      | image + heading + price → ProductCard |
| 6   | `context`        | weak     | a link, or a list item holding one, in the page footer                   | FooterLink                            |
| 7   | `test-id`        | strong   | `data-testid`                                                            | `product-tile-3` → ProductTile        |
| 8   | `class`          | strong   | a class token holding a vocabulary word, in the author's words           | `nav-item` → NavItem, `btn` → Button  |
| 9   | `context`        | weak     | a link or list item inside a landmark                                    | FooterLink, NavItem                   |
| 10  | `class-name`     | weak     | any other author-written class token                                     | `story-row` → StoryRow                |
| 11  | `geometry`       | weak     | full width at the top or bottom, tall and narrow at a side, a small pill | Header, Footer, Sidebar, Chip         |
| 12  | `structure`      | fallback | the root tag                                                             | `<tr>` → TableRow, `<div>` → Block    |

Content signatures: a price with an image, a heading or a call to action ("Add to cart" in ten
languages) is a ProductCard; a round image with a name, a UserCard; an image, a heading and text,
an ArticleCard; a painted box showing one figure in display type (`FIGURE_MIN_FONT_PX`) beside
words and no picture or price, a StatCard (since 0.8); a painted box with a heading, a Card; a form or input group by its inputs. Words
come from class tokens, test ids and tags in any convention (`product_card`, `productCard`),
with run-together compounds split at a known word (`changelogitem` → ChangelogItem), scaffolding
dropped (`-wrapper`, `-styled`) and abbreviations spelled out (`btn` → Button). Tokens made only of
scaffolding (`root`, `inner-wrapper`) name nothing. A design-system namespace is dropped from
tokens first (`src/naming/namespaces.ts`): a first word of at most 4 letters that starts at least
8 distinct tokens on the page and appears nowhere else (`va-timeline-item` → TimelineItem,
`hds-link`). Class normalisation keeps the word breaks of PascalCase classes (since 0.13), so a
prefix glued to the name is found the same way (`MuiListItem-root` → `mui-list-item-root` →
ListItem). Among tokens of as many words, the one with fewer scaffolding words names it
(`sidebar-item` over `collapse__header-wrapper`). A token that is only a generic head (`item`, `link`) takes the landmark around it
(`item` in a nav → NavItem). A logo is told from an icon by its shape: at least twice as wide as
tall. The vocabulary, role and tag tables are data
in `src/naming/vocabulary.ts`. The extractor keeps `data-testid` but not `data-component`, so
only test ids are read. The structure descriptor stays on every component as the fallback
description.

**Names from the page's words** (`src/naming/text-evidence.ts`, `text-language.ts`). Rule 3
reads, for every instance, a label: a control's accessible name (`aria-label` on its wrapper
chain, else its visible text, its `title`, or its icon's `aria-label` or `alt`), a landmark's
`aria-label` or its only heading, and a card's or list item's `aria-label`. It names the
component only when at least `textNameConsensus` of the instances (default 0.8) show the same
label, and, for controls and blocks, at least two instances do: a label one instance shows may be
that instance's content. Text that holds a price, a number, a date or a sentence never becomes a
label, nor does a phrase of more than 3 words or with a number inside ("Last 7 days" is the current
selection), so titles, prices, names and dates never become names. The phrase becomes words: stop
words go, counts at the edges go ("Cart (3)"), and synonyms give the same control the same name on
every site ("Add to bag", "Buy now" → AddToCartButton; "Save for later" → WishlistButton; "On
this page" → TableOfContents). A control adds its head noun (Button, Link, Tab, MenuItem; a link
drawn as a button is a Button); a landmark adds Nav, Sidebar or Section unless its label ends in a
component word (`footer navigation` → FooterNavigation); a block's label names it only when it
already qualifies a component word ("shopping tile" → ShoppingTile). Form fields are left out
(a select's label names its value), as are breadcrumb and pagination navs, whose ARIA names say
more. A label that only ranks a region ("main", "primary navigation"; `rankWords` per
language, since 0.8) names nothing: the aria rule then names a navigation by where it sits, a
Sidebar at a side and a Navbar across the top, as the geometry rule places a header or footer. A
link drawn as a box around a heading is a card the whole of which is clickable, so the aria rule
leaves it to the content signatures rather than calling it a Button. Since 0.13 it also leaves a
button (or a link drawn as one) to the class rules when its class names another kind of
component (`navitem`, `pill`, `customer-card`): the role says only that it is clicked. Only English is read: a phrase in another script names nothing and the component keeps its
structural name. Another language is one more `TextLanguage` (script test, stop words, synonyms)
in `TEXT_LANGUAGES`; no rule changes. The evidence line says what was read and how many instances
agreed (`aria-label "copy link" on 22 of 25`). Snapshot version 2 keeps `alt` and `title` for this;
version 1 snapshots (the first 20 corpus pages) have `aria-label` and visible text only.

**Collisions** (`src/naming/collisions.ts`): among components with the same base name, the one
named by the earliest rule keeps it (the `banner` landmark is the Header, not the most frequent
`<header>` in a card), then the most frequent, then the first on the page; each other one is
qualified by the first evidence that tells it apart: its landmark (`FooterButton`), a class token
the winner lacks (a token ending in a component word of its own is the whole name:
`timeline-item` → TimelineItem), what it shows that the winner does not (`LinkCard`,
`ImageCard`, `IconButton`, `TextButton`), its size when twice as large or small (`LargeCard`,
`SmallCard`), the label its instances agree on when the winner's differs (`FilterButton`), or
else an ordinal (`Card2`). A qualified name never takes one in use, so names are
unique per page. Parts are named by the same rules, without collision resolution.

**Extension point.** Source-component names (React fibers, Vue, Angular and Svelte scope ids,
source maps; plan §6.12 L1–L3) arrive as a rule placed first in `NAMING_RULES`, reading
evidence the subject will carry; LLM naming (Phase 4) renames only weak and fallback names.
Neither is built, and neither needs the rules here to change.

### Variants

`deriveVariants` (`src/variants/derive.ts`) groups a component's member atoms into variants. The
atom with the most instances is the `default` look; every other atom is described by how it
differs from it, most telling first: class modifiers it adds (`btn--primary`, `is-active`,
`badge-danger`), parts it has or lacks (`+ icon`, `no image`) and coarse style (`red`,
`grey text`, `dimmed`, `bold`, `larger`, `bordered`; colours as one plain word). The first two
differences are the label, atoms with the same label are one variant, and an atom with no
difference the signature can see joins the default, so every member atom is in exactly one
variant. Variants list their atoms and instances; the default comes first, then by instance
count.

```bash
pnpm atlas report fixtures/pages/shop-allbirds --top 20
```

```bash
pnpm atlas report --all
```

```bash
pnpm atlas classes --all
```

`report` prints each component with its name, category and naming evidence, its confidence, its
member atoms, its variants and its named parts. `report --all`
prints one line per page with the median engine time of five runs. `classes`
shows how every class name in the corpus is normalised: the tuning loop for the hash detector.

## Evaluation

Ground truth is in `fixtures/pages/<slug>/labels.json` (schema: `packages/schema/src/labels.ts`):
named components, each a list of snapshot node indices, plus `status` (`draft` or `reviewed`),
`reviewedBy`, `reviewerKind` (`human` or `ai` on a reviewed page; absent means human), and the
sha256 of the snapshot the labels were made on. Nodes no component lists are
"not a component". [`docs/labelling.md`](docs/labelling.md) has the labelling rules and the review
workflow, and [`docs/label-review-guide.md`](docs/label-review-guide.md) the review itself.
`fixtures/eval-corpus.json` lists the evaluated pages (all 20 corpus pages, four each of shop, SaaS,
docs, news and dashboard, plus four fresh held-out pages) and marks the held-out ones. All 24
pages carry an **AI review, not a person's**: task 21 reviewed every page and gave every unmatched
High name a verdict as "Claude (AI pass)" (`reviewerKind: "ai"`), at the user's request;
[`docs/ai-review-pass.md`](docs/ai-review-pass.md) reports what it changed and why, and the
before and after eval. No page has a human review yet.

```bash
pnpm atlas select <fixture-dir> '<css selector>'
pnpm atlas add-component <fixture-dir> '<css selector>' --id <id> --name <Name> --category <category> [--synonym <Name>]...
pnpm atlas check-labels [--page <slug>] [--against <git-ref>]
```

`select` resolves a CSS selector against a frozen snapshot (tags, classes and kept attributes) and
prints the node ids with their boxes, for writing labels from DevTools selectors without the engine.
`add-component` writes what `select` finds into `labels.json` as a new component (or, with
`--extend <id>`, as more instances of one), records the selector in its notes, and refuses
anything `check-labels` would flag; `--nodes 12,40` pins ids instead of a selector and
`--unlabelled-only` skips nodes another component already has. `check-labels` validates every
`labels.json` against its snapshot and flags hidden, empty, off-page and doubly labelled same-box
nodes; with `--against main` it also fails any page whose labels do not only add to those at that
ref (a component removed, renamed or recategorised, an instance dropped, notes rewritten). It exits
1 on a problem.

```bash
pnpm label
```

`pnpm label` serves the labelling tool on 127.0.0.1 only (`--port`, `--pages`). It opens in
**review** mode, the workflow in [`docs/label-review-guide.md`](docs/label-review-guide.md): a page
list in suggested order with progress per page and overall, then per page a keyboard-driven queue
of the suspected errors in `fixtures/review-items.json` and every labelled component (accept,
rename, split, merge, add, delete, with undo and autosave), and, once the page is marked reviewed,
a verdict on each unmatched High component's engine name. The review writes `labels.json`,
`review.json` (the frozen draft and the decisions) and `name-verdicts.json` beside the snapshot,
only on the reviewer's actions, and every change passes the `add-component` checks. **Edit** mode is
the free-form editor: it draws the screenshot with the candidate boxes from snapshot rects,
including the boxes below the screenshot's 10,000 px cut; click or `⇧`-drag boxes to assign them to
a component, then name, categorise and save. In both, the Inspector shows each box's node index and
structure descriptor, and `?` lists the shortcuts. Engine output (the atoms overlay, `A`, and the
names) is shown only on a reviewed page, so labels never follow the engine.

```bash
pnpm atlas review-items [--write]
```

`review-items` checks that every item names a labelled page, its draft's components and a selector
that matches, and that the guide's list is rendered from the file; `--write` re-renders it.

```bash
pnpm label:apply labels|names <plan.json>... [--server http://127.0.0.1:5178/]
```

`label:apply` is the scripted review the AI pass used: it applies review plans
(`fixtures/review-plans/<slug>.json`, schema in `tools/label/review-pass/plan.ts`) through a
running `pnpm label` server's own routes, so every change passes the app's validation. `labels`
decides each review item, applies the plan's edits with their reasons (written into the page
notes), confirms every component and marks the page reviewed with the plan's reviewer and kind;
`names` gives the verdicts on the unmatched High components. It refuses a page already reviewed,
an item left open and an edit that changes nothing. In the app, a person signs over an AI review
with ⇧R (`docs/label-review-guide.md`, "Re-reviewing an AI pass").

```bash
pnpm atlas eval [--page <slug> | --split tuning|held-out|fresh-held-out] [--set <setting>=<value>]... [--update-baseline]
```

`eval` runs the engine on each labelled page and compares its top-level components with the labels
(parts are not predicted components, as the labelling guide says) over the
union of labelled and predicted nodes; a node missing on one side is a singleton there. It prints:

- **Per page:** B-cubed precision, recall and F1 over instances, the Adjusted Rand Index,
  components matched one to one (greedy, Jaccard ≥ 0.5), the accepted-name rate (the share of
  matched components whose name is the label's `name` or one of its `synonyms`, compared without
  case or separators) and the change against the baseline. Names never enter P, R or F1.
- **Worst errors per page:** splits (a labelled component spread over predicted ones or not
  predicted), merges (a predicted component mixing labelled ones) and noise (a predicted
  component nobody labelled).
- **Averages:** micro (all items pooled) and macro (mean of pages), for all pages, reviewed labels
  (human), reviewed labels (AI pass), draft labels, and the tuning, held-out and fresh held-out
  sets (an AI review is never pooled with a person's; the per-page `labels` column says
  `AI review`), with the accepted-name rate micro (`names µ`,
  every matched component pooled) and macro (`names M`, the mean of the pages' rates).
- **High confidence:** for the same groups, how many components the engine scored High, the
  share of them matched to a labelled component (plan §6.8 asks ≥ 90%), and the share named as
  labelled, over all High components (plan §10 asks ≥ 60%) and over the matched ones.
- **High names, reviewed** (once a page is reviewed or has a name verdict): plan §10's name rate
  as the plan states it, High components named as a reviewer accepts out of all High. On a reviewed
  page a matched High component is judged by its label's names and an unmatched one by its verdict
  in `name-verdicts.json`; the rest, every High component of a draft page included, is counted as
  unreviewed rather than failed, and stale verdicts (the engine changed the component) are counted
  apart. Every group shows its reviewed and unreviewed counts; `reviewed labels (human)` and
  `reviewed labels (AI pass)` are the reviewed-only groups.
- **Review effect** (for reviewed pages with a `review.json`): each page's P, R, F1 and name rate
  against its frozen draft beside the reviewed labels, and what the review changed.
- **Corrections per page** (`fixes` per page, then median, mean, overrides by kind, missed and
  unjudged per group, under the `default-view` rules): the offline estimate of Gate 1's measure,
  defined below. A second table gives the median and mean under each rule set side by side.

With no reviewed page and no verdict the report is the draft-only report (its human and AI rows
empty).

`--set` overrides one engine setting (any `EngineSettings` field) for a sweep, for example
`--set minConfidence=0.7 --set mergeThreshold=0.8`; the report then starts by naming the overrides,
and `--update-baseline` refuses them, since the baseline records the default engine.
`--split tuning` scores the tuning pages only, so a tuning loop never prints held-out scores;
`--split held-out` and `--split fresh-held-out` are for the logged held-out checks (the fresh set's
looks are logged in `docs/labelling.md`).

The regression rule compares with `fixtures/eval-baseline.json`. It exits 1 when the macro F1 over
the pages it can compare drops by more than 0.02, or any page's F1 drops by more than 0.05
(thresholds in `tools/eval/src/config.ts`). Pages whose labels changed since the baseline are
reported, not judged. `--update-baseline` records the run's scores after an intended change. The
command is CI-ready but runs locally.

#### Corrections per page (offline Gate 1 estimate)

Gate 1 (plan §11) wants a median of 5 or fewer corrections per page, read off the panel's override
count. `tools/eval/src/corrections.ts` estimates that count on the labels: **the fewest panel
overrides that turn the engine's inventory, as the panel lists it, into the labels**. It uses only
the panel's actions (`OVERRIDE_KINDS` in `packages/schema/src/overrides.ts`) with the panel's limits:

1. **Every listed component counts.** Parts are not listed, so they are not counted. Under the
   `default-view` rules below, a component the panel keeps out of its main list counts only when
   it is labelled.
2. **Each atom goes to the labelled component most of its instances belong to** (none, if most are
   unlabelled). The panel moves atoms, never single instances.
3. **Split** takes atoms off a component, one atom or a whole variant per override, never the
   medoid. Atoms of another labelled component cost one split per atom or variant. Unlabelled
   atoms cost a split and a hide each (merging them first saves nothing).
4. **Hide** removes a component whose medoid no label covers, unless a name verdict that still
   applies accepts it (no override) or renames it (a rename).
5. **Merge** joins the pieces of one labelled component: one override per piece beyond the first.
   The merge keeps the name of a piece whose name is accepted, if there is one.
6. **Rename**, once per labelled component, unless a piece's name is accepted by the label's name,
   a synonym, or a name verdict that still applies. A split-off piece carries a generated name
   (`ButtonSplit`), so it counts as unaccepted.

What no override can do is reported apart, not counted: `missed` (a labelled component no listed
component holds; the panel cannot add one) and stray instances (instances in an atom whose
majority belongs elsewhere).

**Aligned with the written convention (task 27).** Rules 1 and 4 above were task 26's reading. An
audit against `docs/labelling.md` and `docs/ai-review-pass.md`, made before any number was looked
at, found two places where they counted a hide that the convention does not ask for. Both
definitions stay in the code as named rule sets (`CORRECTION_RULES` in `corrections.ts`), so every
report can show them side by side.

- **A verdict judges the component, not only its name.** Source: `docs/ai-review-pass.md`, "Then
  names". A verdict says one of three things: the name is acceptable, the component is real but
  misnamed, or it is not a component. It applies while the component has the id and instances the
  reviewer saw (`verdictApplies` in `review.ts`, the test `resolveVerdict` always made). An _accepted_ or _renamed_ verdict
  therefore means a real component, which never needs a hide. It needs a rename only if its
  current name is not one the reviewer accepted or gave. A _not a component_ verdict is a hide.
  Under task 26, an accepted or renamed component whose engine name had since changed counted as a
  hide.
- **An unlabelled single instance with no verdict is unjudged, not a hide.** Sources:
  `docs/labelling.md`, "Single instances are welcome but optional", and `docs/ai-review-pass.md`,
  "Single instances stay optional". Labels leave out one-off components on purpose, so a missing
  label says nothing about a component with one instance. It is reported as `unjudged`, not
  counted. The same applies to a one-instance group split off a labelled component: the split
  counts, the hide does not.
- **Unchanged, because the convention supports it:** an unlabelled component with two or more
  instances and no verdict is still a hide. Repeated units are labelled "wherever they repeat"
  (`docs/labelling.md`, "Pieces inside a component"). The one exception the convention makes is
  mock-up units the user kept out (Q5). These are recorded as real only through verdicts
  (`docs/ai-review-pass.md`, "Mock-up units the user kept out"), and the first rule covers them.
  Mock-up units with no verdict (Medium components were never given one) still count, so the
  estimate stays an upper bound there.
- **What the panel lists by default (`defaultView`).** Only components in the panel's main list
  need a hide. Components in the collapsed "Unnamed shapes" group (see "Inventory and overlay") are
  out of the main list until they are opened. Section membership comes from one shared function,
  `listSection` in `packages/inventory/src/list-section.ts`, which the panel and the eval both
  call. A labelled component in that group still has to be brought out: renaming it does that,
  so it always counts a rename, even when its name is accepted.

The three rule sets are `task-26` (the old reading), `convention` (the two convention rules, with
every component listed) and `default-view` (the convention plus the default view). The corrections
table reports `default-view`, and a second table shows all three per group.

Known approximations:

- **An upper bound on a tester's count.** A tester stops "when the list is one you would accept",
  not when it matches the labels exactly, and may hide a lump rather than split it atom by atom.
- **The labels are AI-reviewed** (0 of 24 pages have a human review). The estimate inherits their
  choices, such as which units of a product mock-up count (`docs/labelling.md`).
- **Unjudged single instances are not all components.** The convention makes them optional, so
  the estimate counts no hide for one with no verdict. That holds even where a hide is plain from
  the screenshot: on the tuning pages, two of the 11 are NPR ad sidebars, which the convention
  leaves out. A person's verdict is what would settle them; the count is reported so it stays
  visible.
- **Generated split names never count as accepted**, though one might match by chance.
- **Atoms are assigned by majority**, and variants are covered greedily, largest first. Variants
  never share an atom, so that cover is exact.
- **Undo, "Show again" and re-attachment after a rescan** are not modelled. The estimate is one scan,
  corrected once.

Metrics are pure (`tools/eval`). A new predictor plugs in as another `Predictor`:
`Snapshot → { clusters, nodeOf }`; a cluster's `name` feeds the accepted-name rate.

### Labelling convention (task 17, draft labels)

Task 16 found that most unmatched High components were pieces inside another component that the
drafts left out. The user ruled on what counts (`docs/labelling.md`, "Pieces inside a
component"): buttons, table rows (and header rows repeated across tables), badges and status
pills, inputs, chips and category tags, and links drawn as buttons are components of their own;
icons are parts. Task 17 applied that to all 24 pages, additively (`check-labels --against main`
passes on every page) and from the DOM and screenshots only. 12 pages gained 26 components and
222 instances; the other 12 already followed the convention. The engine is unchanged (0.6.0), so
the change below is the convention alone.

| macro, main labels → convention | P             | R             | F1            | ARI           | High | High matched | High names / all | High names / matched | names µ / M        |
| ------------------------------- | ------------- | ------------- | ------------- | ------------- | ---- | ------------ | ---------------- | -------------------- | ------------------ |
| all 24                          | 0.755 → 0.776 | 0.753 → 0.740 | 0.736 → 0.742 | 0.544 → 0.552 | 289  | 62% → 66%    | 40% → 43%        | 64% → 65%            | 51 / 50 → 52 / 51% |
| tuning (14)                     | 0.796 → 0.820 | 0.745 → 0.730 | 0.761 → 0.767 | 0.605 → 0.606 | 175  | 61% → 66%    | 39% → 45%        | 65% → 68%            | 53 / 53 → 55 / 55% |
| held-out (6)                    | 0.723 → 0.748 | 0.795 → 0.781 | 0.738 → 0.751 | 0.556 → 0.589 | 64   | 66% → 67%    | 41% → 41%        | 62% → 60%            | 44 / 43 → 43 / 42% |
| fresh held-out (4)              | 0.660 → 0.661 | 0.715 → 0.710 | 0.645 → 0.640 | 0.311 → 0.309 | 50   | 64% → 64%    | 40% → 40%        | 63% → 63%            | 53 / 51 → 53 / 51% |

Precision rises because pieces the engine already reported as components now count as right; recall
falls a little where the engine misses the new pieces. Per page (F1): news-npr +0.047 (caption and
play buttons), saas-linear +0.038 (icon buttons and label chips of the drawn app), news-techcrunch
+0.078 (category tags), dash-adminlte +0.011, docs-python +0.007; news-bbc −0.025 and dash-tabler
−0.017, whose new tags and status dots the engine does not predict at all.

The engine under-reports three kinds of the newly labelled pieces, which is the next engine task:

- **Text-only tags:** news-bbc CategoryTag, 17 instances, none predicted. news-techcrunch's
  CategoryTag (52) matches, but only through one predicted `Button` holding 35 of them and 1
  unlabelled link; 9 are not predicted and 8 sit in another cluster.
- **Empty indicator boxes:** dash-tabler StatusDot (8 px dots), 13 instances, none predicted.
- **Custom checkboxes:** dash-adminlte Checkbox, 6 instances, none predicted (dash-mui's 21, labelled
  before, are not predicted either).
- **Merged look-alikes:** news-verge's two GalleryArrow buttons join 22 CopyLinkButtons in one
  predicted cluster; saas-linear's IconButton (21) is split five ways.

The baseline (`fixtures/eval-baseline.json`) was re-recorded with the user's go-ahead on all 24
pages, the fresh held-out pages included for the first time: engine 0.6.0, macro F1 0.742.

### Engine 0.13 results (AI-reviewed labels)

Task 28 worked on two kinds of correction that engine 0.12.0 left on the table:

- **missed components:** labelled components the engine never lists, which no override can add;
- **fixable names:** renames where the label's name is in the page's own words, but naming picked
  another.

Everything was diagnosed and tuned on the 14 tuning pages. The held-out and fresh held-out sets
were looked at once, a plain `pnpm atlas eval` of the finished 0.13.0, logged in
`docs/labelling.md`. The "before" columns for those two sets are task 27's look 2 (engine 0.12.0),
already on record. The baseline is engine 0.12.0 (macro F1 0.812). These labels were reviewed by
an AI pass, not a person (0 of 24 pages have a human review). None of this is a Gate 1 result.

**1. Missed components (engine 0.12.0, tuning pages, 60).** Each was followed through the
pipeline to where most of its instances drop out:

| where it is lost                                          | missed | controls | nav | forms | cards | layout | other | fixable in the engine?                                                                             |
| --------------------------------------------------------- | ------ | -------- | --- | ----- | ----- | ------ | ----- | -------------------------------------------------------------------------------------------------- |
| single instance by design (the label has one instance)    | 19     | 1        | 6   | 4     | 1     | 5      | 2     | no: one instance cannot show it repeats; listing every single instance would flood the list        |
| split below the threshold (each instance its own cluster) | 12     | 5        | 0   | 2     | 2     | 0      | 3     | partly: **3 fixed** (a link and a button with the same classes); the rest share no author's name   |
| never a candidate: not meaningful                         | 10     | 1        | 0   | 2     | 3     | 1      | 3     | mostly no: unstyled one-off wrappers, a checkbox's hidden input, header cells, flags as lone icons |
| folded into a larger component as a part                  | 8      | 2        | 1   | 2     | 1     | 0      | 2     | no: 3 are the same box as their `li`, labelled on the inner link (see below)                       |
| never a candidate: plain text                             | 5      | 0        | 4   | 0     | 0     | 0      | 1     | **2 fixed** (HN's two link rows); the rest are breadcrumbs written as text                         |
| inside another component's atom (identical look)          | 3      | 0        | 3   | 0     | 0     | 0      | 0     | no: the same element and style as the larger component                                             |
| too large, a frame, below `minConfidence`                 | 3      | 0        | 1   | 0     | 0     | 0      | 2     | no                                                                                                 |

Examples: HN's `new | past | comments` row and its footer row (plain text, 16 instances); angular's
`a.docs-primary-btn` beside `button.docs-primary-btn` (split); stripe's case-study card and two NPR
toolbar links, where the `li` and its link are one box and the label sits on the link (part). The
tightest-box rule keeps such an `li` because the labels sit on it 85 times in 93; the eval counts
the two nodes apart, which is an eval question, not an engine one.

**2. Renames (engine 0.12.0, tuning pages, the 81 of 90 that name a labelled component).** For
each, the component's own words were searched for the label's name or a synonym: classes (shared
or on some members), ARIA labels, agreed text, test ids, the role, and the classes of the box's
children and frames.

| why the label's name lost                                            | renames | examples                                                                  | addressed in 0.13                                      |
| -------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| **unfixable:** the name is not on the page                           | 28      | `VoteButton`, `SponsorTile`, `ApiEntry`: design names, not in the markup  | –                                                      |
| the base name is accepted, a collision qualifier was added           | 12      | `LargeCard`, `SmallButton`, `Button2`: names kept unique (plan §6.9)      | no, by design                                          |
| **fixable:** the role noun (`Button`) beat a class naming the kind   | 7       | `navitem`, `pill`, `sidebar-item`, `ingredientbutton`, `stats-menu__stat` | yes, where the class names a kind the vocabulary knows |
| **fixable:** a design-system prefix glued to the name                | 2       | `MuiListItem-root`, `MuiSelect-root` read as `muilistitem`, `muiselect`   | yes                                                    |
| **fixable:** another token of the component's own was picked         | 8       | `header-usp-banner`, `toc-item-h2`, `collapse__header-wrapper`            | the scaffolding tie only                               |
| **fixable:** a test id, the content rule or a class answered first   | 7       | `footer-navigationPanelLink-read` over the footer, `navigation-item`      | no                                                     |
| **fixable:** a brand prefix (`npr-`) the namespace rule rejects      | 2       | `npr-footer__module`, aria-label "NPR audio player"                       | no                                                     |
| **fixable:** the word is on a child, the frame, or some members only | 13      | HN's `votearrow` child, adminlte's `li.nav-item` frame                    | no                                                     |
| other                                                                | 2       | a class-dump name over `Section`; an accepted name counted via its merge  | no                                                     |

After 0.13.0 the tuning pages have 79 renames: 30 not on the page (two more, from components it
now finds), 13 collision qualifiers, and 36 fixable (40 before).

The fixable ones lost at four steps: the `aria` rule's `Button` beating a class that names
another kind (`navitem`, `pill`, `sidebar-item`); a design-system prefix glued to the name
(`MuiListItem-root` lower-cased to `muilistitem`, so the namespace was never found); token choice
among several of as many words (`collapse__header-wrapper` over `sidebar-item`, alphabetically);
and the word sitting on a node naming never reads (a child, a frame, or only some instances).

**3. Changes** (engine 0.13.0), each general and unit-tested:

- **A run of links is a navigation** (`isInLinkRun`, `candidates/text-flow.ts`). Three or more
  inline links on one line, with at most three characters between each pair (`|`, `·`), are
  candidates rather than words of a sentence. A word between links (`Terms and Privacy`) keeps it
  a sentence, and two links (`Title (example.com)`) are a line of type. Lengths only, so a no-text
  scan reads it the same.
- **One control in two elements** (`areOneControl`, `similarity/atom-similarity.ts`). Controls
  drawn as a box with a `link` or `button` role and exactly the same class names, only the skin
  apart, are declared variants whatever their tag (`a.btn` and `button.btn`).
- **Class names keep their word breaks** (`lowerCaseWords`, `normalise/classes`).
  `MuiListItem-root` becomes `mui-list-item-root`, so a prefix glued in PascalCase is found as a
  namespace like `va-`. Capitals that break no words (a hash like `hYgvWx`) are lower-cased in place.
- **The author's kind over the role** (`authorNamesOtherKind`, `naming/rules.ts`). A button, or a
  link drawn as one, whose class names another kind of component is left to the class rules,
  which answer in their own place, so a collision ranks them as any class name.
- **Less scaffolding wins a tie** (`bestToken`). Among tokens of as many words, the one with
  fewer scaffolding words (`wrapper`, `inner`) names the component.

New components with only a structural name (HN's links, `Link`) go to the "Unnamed shapes"
group, as task 27 intended; those with a real name join the main list.

**Before and after** (corrections median / mean per page, the mean per page by kind: rename /
hide / merge / split, and missed in all):

| set            | 0.12.0                                   | 0.13.0                                   |
| -------------- | ---------------------------------------- | ---------------------------------------- |
| tuning (14)    | 14.5 / 15.4 · 6.4 / 4.6 / 3.1 / 1.1 · 60 | 13.5 / 15.2 · 6.2 / 4.6 / 3.1 / 1.4 · 55 |
| held-out (6)   | 16 / 18.0 · 8.3 / 3.0 / 4.8 / 1.8 · 18   | 16 / 17.8 · 8.2 / 3.0 / 4.8 / 1.8 · 18   |
| fresh (4)      | 15.5 / 15.5 · 6.8 / 4.8 / 3.5 / 0.5 · 32 | 15.5 / 17.0 · 7.3 / 4.8 / 3.8 / 1.3 · 31 |
| all pages (24) | 15 / 16.0 · 7.0 / 4.3 / 3.6 / 1.2 · 110  | 15 / 16.2 · 6.9 / 4.2 / 3.6 / 1.5 · 104  |

The fresh set's mean rose because of one page: dash-tabler went from 17 to 23. It gained
components it had missed (+0.010 F1), and those need renames and splits. A missed component is
not counted, while a found one with a wrong name is.

Scores (macro P / R / F1; micro P / R / F1; High components; matched; names over all High / over
matched High; "accepted (reviewed)"):

| set            | macro 0.12.0 → 0.13.0                         | micro 0.12.0 → 0.13.0                         | High      | matched   | names all High | names matched High | accepted (reviewed) |
| -------------- | --------------------------------------------- | --------------------------------------------- | --------- | --------- | -------------- | ------------------ | ------------------- |
| tuning (14)    | 0.869 / 0.825 / 0.843 → 0.865 / 0.841 / 0.849 | 0.865 / 0.842 / 0.853 → 0.863 / 0.849 / 0.856 | 145 → 150 | 75% → 76% | 59% → 59%      | 78% → 78%          | 72% → 73%           |
| held-out (6)   | 0.791 / 0.798 / 0.789 → 0.791 / 0.798 / 0.789 | 0.768 / 0.766 / 0.767 → 0.768 / 0.766 / 0.767 | 48 → 50   | 81% → 78% | 52% → 50%      | 64% → 64%          | 60% → 60%           |
| fresh (4)      | 0.752 / 0.769 / 0.740 → 0.750 / 0.773 / 0.743 | 0.744 / 0.743 / 0.744 → 0.742 / 0.747 / 0.745 | 39 → 38   | 77% → 74% | 51% → 50%      | 67% → 68%          | 62% → 62%           |
| all pages (24) | 0.830 / 0.809 / 0.812 → 0.827 / 0.819 / 0.816 | 0.824 / 0.809 / 0.816 → 0.822 / 0.814 / 0.818 | 232 → 238 | 77% → 76% | 56% → 56%      | 73% → 73%          | 67% → 68%           |

Pages that moved against the baseline (engine 0.12.0): up dash-vuestic +0.031, news-hn +0.026,
dash-adminlte +0.021, dash-tabler +0.010, docs-angular +0.004; down shop-gymshark −0.001. The
regression rule holds: overall +0.004 and no page below −0.05. The held-out "accepted (reviewed)"
stays at its 60% floor. High grew by 6, every one a named component; none is a new structural
name. With the user's go-ahead, the baseline was then re-recorded at engine 0.13.0 (macro F1 0.816,
identical to look 1).

**What this says about Gate 1.** The median stays at 15 per page (mean 16.2). Most missed
components are single instances, which repetition cannot find, and most remaining renames are
names the page does not carry or qualifiers that keep names unique. Six missed components and six
names came back. The rest of the fixable names need naming to read words outside the component's
own box (a child's class, the frame's class), which is a larger change with its own risks.

### Engine 0.12 results (AI-reviewed labels)

Task 27 worked on the corrections estimate, which engine 0.11.0 left at a median of 18 per page
against Gate 1's 5. The order was honest first, then product:

1. Make the metric say what the written labelling convention says.
2. Diagnose the remaining hides and merges.
3. Change only what that diagnosis supports.

Everything was diagnosed and tuned on the 14 tuning pages. The held-out and fresh held-out sets
were looked at three times, logged in `docs/labelling.md`:

- look 1: engine 0.11.0 with the new metric, before any product change;
- look 2: the finished 0.12.0;
- look 3: a reporting-only run of both engines for the by-kind table below.

The baseline is engine 0.10.0 (macro F1 0.801). These labels were reviewed by an AI pass, not a
person (0 of 24 pages have a human review). None of this is a Gate 1 result.

**1. The metric, aligned with the convention.** "Aligned with the written convention" under
"Corrections per page" gives the rules and their sources. They were written down before any
number was read. Two of task 26's rules counted hides the convention does not ask for:

- a renamed or accepted verdict whose component the engine had since renamed;
- an unlabelled single instance nobody judged.

On engine 0.11.0 this moves the all-pages mean from 19.6 to 19.1, and the median stays at 18. That
is the whole of the metric's part. The rest of the drop below is product.

**2. Diagnosis (engine 0.11.0, tuning pages, convention rules).**

Hides (94 on 14 pages; by kind):

| kind                                                       | hides | High / Medium | single instance | examples                                                     |
| ---------------------------------------------------------- | ----- | ------------- | --------------- | ------------------------------------------------------------ |
| named from structure only (`Block`, `LargeBlock`, `Image`) | 28    | 0 / 28        | 0               | mock-up layers on saas-linear and saas-stripe, nuxt's blocks |
| a class dump for a name                                    | 15    | 0 / 15        | 0               | `Edgeglow`, `OrderLast`, `MuidatagridColumnheader…`          |
| other unlabelled components with a specific name           | 35    | 1 / 34        | 0               | footer icon links, mock-up rows (`PropertyRow`), nav links   |
| a "not a component" verdict                                | 16    | 10 / 6        | 2               | ad slots, `Internal` (inline code links), a page section     |

The engine lists no Low component (they are cut at 0.6), so every hide is High (11) or Medium
(83). Only 2 are single instances, and a verdict rejected both. Collapsing single-instance or Low
regions, the first idea, would have changed nothing. What separates noise from components is the
name's evidence. Among Medium components named from structure alone, 30 are unlabelled and 12
labelled; among every other Medium component, 59 and 106.

Merges (54 on 14 pages). Most are one labelled component listed as several looks. A look-alike
the engine already knows is related: same tag, role and class names, but listed apart. Those
groups split by whether the looks sit in one container:

- same classes, siblings in one container: 19 pairs, every one a single labelled component or
  none (docs-python's `dl.function.py` entries, saas-linear's issue cards with and without an
  image, stripe's bento cards);
- same classes, never side by side: 7 of the 26 such groups joined different components (a navbar
  item and a sidebar item, a stat card and a timeline card).

At atom level, sibling pairs with the same classes were one component 314 times and two
components 15 times. 14 of those 15 differ in arrangement: NPR's featured and standard promo
cards, which the convention labels apart by layout. Requiring the same arrangement too keeps 301
right pairs and 1 wrong one.

**3. Changes**, each general and unit-tested:

- **The panel's default view** (`listSection`, see "Inventory and overlay"): Medium components
  named only from their structure go to a collapsed, labelled "Unnamed shapes" group. Nothing is
  deleted, and a search or an edit reaches them. The eval models exactly this: it calls the same
  function, and a labelled component in the group counts a rename to bring it out.
- **Sibling looks** (`areSiblingLooks`, `similarity/atom-similarity.ts`; `joinSiblingLooks`,
  `components/cluster-atoms.ts`; engine 0.12.0). Atoms are declared variants, whatever their
  structure and skin, when four things hold:
  - they have one root (tag and role);
  - they carry exactly the same class names;
  - they share a container;
  - they share an arrangement.

  Average linkage alone left a family of looks spread over several sections in pieces, so any
  such pair also joins its two clusters, transitively. A merge threshold above the
  declared-variant floor turns this off, as it does every declared variant.

Not done, because the diagnosis does not support it: hiding by default anything a label covers,
auto-accepting a suggestion, or collapsing single instances (2 hides in 94, both rejected by a
verdict).

**Before and after** (corrections median / mean per page, then the mean per page by kind:
rename / hide / merge / split):

| set            | old metric, 0.11.0                | new metric, 0.11.0, every component listed | new metric, 0.11.0, default view    | new metric, 0.12.0, default view    |
| -------------- | --------------------------------- | ------------------------------------------ | ----------------------------------- | ----------------------------------- |
| tuning (14)    | 16 / 18.9 · 6.2 / 7.6 / 3.9 / 1.1 | 16 / 18.1 · 6.4 / 6.7 / 3.9 / 1.1          | 15.5 / 16.0 · 6.4 / 4.6 / 3.9 / 1.1 | 14.5 / 15.4 · 6.4 / 4.6 / 3.1 / 1.1 |
| held-out (6)   | 23 / 21.7 · 8.2 / 6.5 / 5.2 / 1.8 | 22.5 / 21.5 · 8.2 / 6.3 / 5.2 / 1.8        | 16 / 18.2 · 8.2 / 3.0 / 5.2 / 1.8   | 16 / 18.0 · 8.3 / 3.0 / 4.8 / 1.8   |
| fresh (4)      | 19 / 19.3 · 7.0 / 7.5 / 4.0 / 0.8 | 19 / 19.3 · 7.0 / 7.5 / 4.0 / 0.8          | 16.5 / 16.5 · 7.0 / 4.8 / 4.0 / 0.8 | 15.5 / 15.5 · 6.8 / 4.8 / 3.5 / 0.5 |
| all pages (24) | 18 / 19.6 · 6.8 / 7.3 / 4.2 / 1.3 | 18 / 19.1 · 6.9 / 6.8 / 4.2 / 1.3          | 15.5 / 16.6 · 6.9 / 4.3 / 4.2 / 1.3 | 15 / 16.0 · 7.0 / 4.3 / 3.6 / 1.2   |

Not counted: 12 unjudged single instances (11 on tuning) and 110 missed labelled components, 112
on 0.11.0. The all-pages mean of 19.6 → 16.0 breaks down as:

- metric: −0.5
- default view: −2.5
- engine: −0.6

Scores (macro P / R / F1, micro F1, High components, matched, "accepted (reviewed)", names µ):

| set            | 0.11.0 P / R / F1     | 0.12.0 P / R / F1     | micro F1      | High      | matched   | accepted (reviewed) | names µ   |
| -------------- | --------------------- | --------------------- | ------------- | --------- | --------- | ------------------- | --------- |
| tuning (14)    | 0.875 / 0.801 / 0.832 | 0.869 / 0.825 / 0.843 | 0.843 → 0.853 | 142 → 145 | 76% → 75% | 71% → 72%           | 59% → 58% |
| held-out (6)   | 0.792 / 0.784 / 0.782 | 0.791 / 0.798 / 0.789 | 0.760 → 0.767 | 49 → 48   | 80% → 81% | 60% → 60%           | 43% → 43% |
| fresh (4)      | 0.741 / 0.759 / 0.728 | 0.752 / 0.769 / 0.740 | 0.727 → 0.744 | 39 → 39   | 77% → 77% | 62% → 62%           | 55% → 55% |
| all pages (24) | 0.832 / 0.790 / 0.802 | 0.830 / 0.809 / 0.812 | 0.805 → 0.816 | 230 → 232 | 77% → 77% | 67% → 67%           | 55% → 54% |

Pages that moved against the baseline (engine 0.10.0):

- up: docs-python +0.067 (its API entries joined), docs-angular +0.055, news-verge +0.042, news-npr
  +0.040, news-techcrunch +0.032, saas-stripe +0.021;
- down: saas-linear −0.013 (mock-up looks joined that the labels keep out) and docs-react −0.007.

The regression rule holds: overall +0.012, and no page below −0.05. With the user's go-ahead, the
baseline was then re-recorded at engine 0.12.0 (macro F1 0.812, identical to look 2). The held-out "accepted
(reviewed)" stays at 60%. That is its floor, as before. Two components a verdict judged real grew instances by joining a sibling look: saas-linear's
`SmallButton` and saas-stripe's receipt rows. Their verdicts therefore no longer apply, and they
count as hides again.

**What this says about Gate 1.** The estimate is now a median of 15 per page (mean 16.0), against
Gate 1's 5. Hides were the part the convention and the default view could honestly remove (7.3 →
4.3 a page), and merges the part the engine could (4.2 → 3.6). What remains is mostly renames
(7.0 a page): names the page itself does not carry. No structural rule can produce those without
knowing the site's design vocabulary. Tester sessions will show how much of the remainder a tester
actually corrects.

### Engine 0.11 results (AI-reviewed labels)

Task 26 added the corrections estimate above and worked on reducing it. Everything was diagnosed and
tuned on the 14 tuning pages. The held-out and fresh held-out sets were looked at twice, both plain
`pnpm atlas eval` runs of all 24 pages, logged in `docs/labelling.md`: engine 0.10.0 before, and the
finished 0.11.0 after. The baseline is engine 0.10.0 (macro F1 0.801). These labels were reviewed by
an AI pass, not a person (0 of 24 pages have a human review), so none of this is a Gate 1 result.

**Diagnosis (engine 0.10.0, tuning pages).** 265 estimated overrides on 14 pages, a median of 16.5.
Each override is classed by what it acts on:

| cause                                               | overrides | pages | examples                                                                       |
| --------------------------------------------------- | --------- | ----- | ------------------------------------------------------------------------------ |
| one component listed as several looks (merge)       | 55        | 10    | 11 `dl.py` API entries on docs-python; 8 icon-button looks on saas-linear      |
| a specific name, but not the label's (rename)       | 48        | 11    | SidebarLink → CategoryNavItem, HeaderUspBanner → AnnouncementBar               |
| class-named regions: mock-ups, graphics (hide)      | 41        | 8     | saas-linear's and saas-stripe's product mock-ups, a slider's slides            |
| generic name (rename)                               | 38        | 11    | IconButton → ColorSwatch, Button → SidebarNavItem, ListItem → PageItem         |
| unnamed layout blocks (hide)                        | 27        | 10    | `Block div(div+)`, lone images in a mock-up                                    |
| other unlabelled components (hide)                  | 24        | 10    | footer icon links, ad slots, a rating in a mock-up                             |
| link lumps (split)                                  | 13        | 4     | docs-svelte's NavLink ×93 holding top-bar and on-page links; saas-nuxt's links |
| layouts merged (split)                              | 6         | 4     | news-bbc's compact and standard story cards; news-npr's promo-card layouts     |
| extra unlabelled atoms in a component (split, hide) | 6         | 2     | news-bbc's hero card, dash-adminlte's sidebar links                            |
| docs noise: inline code, terms (hide)               | 5         | 2     | docs-python's cross-reference links `a(code)` ×77, `dt` terms                  |
| stray text links (hide)                             | 2         | 2     | saas-linear's legal links, docs-python's nav links                             |

The 64 labelled components the engine never lists are not in the count: no override adds one.

The causes the known limits name are small on the tuning pages: link lumps 13, layouts merged 6,
docs noise 5. Their large cases are on the fresh pages (news-verge, docs-react), which this task may
not tune on. Two thirds of the estimate is names (86) and components nobody labelled (92). Most of
those are product mock-ups the labels leave out on some pages and include on others, and design
names the page does not carry (VoteButton, ColorSwatch).

**Changes**, each a general rule with unit tests:

- **Same structure, another shape** (`hasSameStructure`, `similarity/atom-similarity.ts`). Atoms
  with the same elements below the root, a shared class token and only the skin apart are declared
  variants, whatever their shape hash. The shape hash also holds layout, run lengths and text kinds,
  so one list item wrapping to two lines was another component. Leaves are left out: two childless
  links share no structure. A prototype that paired any two atoms sharing half their paths gained
  more F1 (+0.006) but merged dash-vuestic's table, timeline and chart cards. That is the "layouts
  merged" cause, so it was dropped.
- **A heading's permalink is its text** (`isHeadingPermalink`, `candidates/text-flow.ts`). A
  fragment link directly in a heading, unpainted, is the heading's type, so a title row whose words
  sit in that link is a block of type. A link to another page, or a painted anchor, is not.
- **Text in an editable text box is text** (`isInsideTextEntry`). What sits under
  `role="textbox"` or a `textarea`, such as a code editor's lines, a painted active line included,
  is the text being edited, not a component.

Tried and dropped: a context signal for leaf links (a link's parent stands in for the structure it
lacks). It split docs-svelte's lump but cost news-bbc 0.057 F1 (below the per-page rule) and the
tuning set 0.004. Also dropped: treating an unstyled atom as matching any skin (F1 +0.001),
and letting a heading row keep a decorative graphic, which contradicts "a heading beside an icon is
a component" (a feature item).

**Before and after** (macro P / R / F1; corrections median / mean per page; High components, the
share matched, and "accepted (reviewed)"):

| set            | 0.10.0 P / R / F1     | 0.11.0 P / R / F1     | micro F1 0.10 → 0.11 | corrections 0.10.0 | corrections 0.11.0 | High 0.10 → 0.11 | matched   | accepted (reviewed) | names µ   |
| -------------- | --------------------- | --------------------- | -------------------- | ------------------ | ------------------ | ---------------- | --------- | ------------------- | --------- |
| tuning (14)    | 0.876 / 0.795 / 0.829 | 0.875 / 0.801 / 0.832 | 0.840 → 0.843        | 16.5 / 18.9        | 16 / 18.9          | 141 → 142        | 76% → 76% | 71% → 71%           | 59% → 59% |
| held-out (6)   | 0.792 / 0.783 / 0.782 | 0.792 / 0.784 / 0.782 | 0.760 → 0.760        | 23 / 21.5          | 23 / 21.7          | 49 → 49          | 80% → 80% | 60% → 60%           | 43% → 43% |
| fresh (4)      | 0.744 / 0.758 / 0.729 | 0.741 / 0.759 / 0.728 | 0.728 → 0.727        | 18.5 / 18.8        | 19 / 19.3          | 39 → 39          | 77% → 77% | 62% → 62%           | 55% → 55% |
| all pages (24) | 0.833 / 0.786 / 0.801 | 0.832 / 0.790 / 0.802 | 0.804 → 0.805        | 18 / 19.5          | 18 / 19.6          | 229 → 230        | 77% → 77% | 67% → 67%           | 55% → 55% |

The pages that moved: saas-stripe +0.022 and docs-angular +0.017 (variants joined), dash-adminlte
+0.005, techcrunch +0.001, saas-linear −0.002, dash-mui −0.003, docs-react −0.007. Everything else
is within ±0.001. The regression rule holds: overall +0.001 and no page below −0.05. The held-out
"accepted (reviewed)" stays at 60%.

**What this says about Gate 1.** On these labels the estimate is a median of 18 overrides per page
(16 on the tuning set), against Gate 1's 5. The engine rules here barely move it. The estimate is
an upper bound (see the approximations), but the gap is large. It is mostly names and components
nobody labelled, which structural rules cannot fix without knowing the site's design vocabulary.
Tester sessions will show how much of it a tester actually corrects.

### Engine 0.10 results (AI-reviewed labels)

Task 23 worked on plan §10's High-confidence name rate ("accepted (reviewed)" in `pnpm atlas eval`),
which engine 0.9.0 left at 56% overall and 48% on the held-out set. Everything was diagnosed and
tuned on the 14 tuning pages, reading only their labels and name verdicts; the held-out and fresh
held-out sets were looked at once (`docs/labelling.md`). The baseline was engine 0.9.0 on the
AI-reviewed labels (macro F1 0.800); after the task, with the user's go-ahead, it was re-recorded
at engine 0.10.0 (macro F1 0.801). These labels were reviewed by an AI pass, not a person (0 of
24 pages have a human review): the numbers are not §10 gate results.

**How a High component is counted.** On a reviewed page, a High component that matches a labelled
one is judged by the label's name and synonyms; one that matches none is judged by its name
verdict, if the verdict still applies (same id and instances): "not a component" is rejected,
"accepted" is accepted while the name is the one judged, "renamed" is accepted once the engine
gives the reviewer's name and rejected while it keeps the judged one. A High component with no
verdict, or whose name changed to one nobody judged (a stale verdict), is unreviewed: left out of
"accepted (reviewed)", counted as not accepted in "accepted (all)". So taking a rejected
component out of High, or renaming an unmatched one to an unjudged name, raises "accepted
(reviewed)" without a better name; the second is a metric effect, and none of this task's
changes did it (below).

**Diagnosis (engine 0.9.0, tuning pages).** 179 High components: 99 accepted, 71 rejected, 9
unreviewed.

| cause                                | n (0.9.0) | examples                                                                                                                              | fixable                                                                                                       | n (0.10.0) |
| ------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------- |
| unmatched, verdict "not a component" | 23        | inline code `code` ×17 and ⌘ K `kbd` hints named Badge; sortable column headers; card titles `div(h1)`; ad slots; a MUI badge wrapper | engine: typography and table slots are no candidates (7 gone); 6 more were named by a guess (Medium)          | 10         |
| unmatched, verdict "renamed"         | 9         | a `nav` named Navigation (Breadcrumb); page links named Button (PageLink); a cookie card named Modal                                  | partly: 3 named by a guess or the tag alone went Medium; the rest need words the page does not carry          | 6          |
| matched, name not accepted           | 39        | IconButton for colour swatches, `FiltersPanelFilterOptionLabelDiscounthtlSelect` (one instance's test id), ListItem, Navigation       | engine for generic and per-instance names (2 now accepted, 14 Medium); the rest are design names (VoteButton) | 24         |
| unreviewed: no verdict               | 4         | a `div(svg)` checkbox, a sidebar link named Button                                                                                    | metric: new since the AI pass; not failures                                                                   | 3          |
| unreviewed: stale verdict            | 5         | Chip2 (judged as Badge2), SmallButton (judged as LabelButton)                                                                         | metric: the engine renamed them after the verdict; 3 went Medium                                              | 2          |
| accepted (matched 86, verdict 13)    | 99        |                                                                                                                                       |                                                                                                               | 96         |

The strongest signal was the name's own evidence: the 31 High components whose `semantic` input
was below 1 (named by a weak rule, by the tag alone, or told apart only by a qualifier or number)
held 5 accepted names and 22 rejected ones. Single-instance components (nearly all landmarks) were not a cause: 31 of the 38 were accepted. Where the 71 rejected went: 39 kept their verdict or label outcome, 2 became accepted
(Navbar, DotIndicator), 23 moved to Medium, 7 are no longer candidates; none was renamed into
"stale" or "unreviewed". 5 accepted components moved to Medium with them (FooterLink ×85 and
NavLink, named by their landmark; Day, DirectChatMessage, TimelineItem, named by a qualified or
weak rule).

**Changes**, each a general rule with unit tests (tuning "accepted (reviewed)" is the running total):

| change                                                                                                                                                                                                                                                                                                                          | tuning names               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| **High needs a strong name of its own** (`components/confidence.ts`, `CONFIDENCE_HIGH_MIN_SEMANTIC` = 1): a score of 0.80 or more with a name from a weak rule, the structural fallback or a qualifier bands Medium. It bands and never cuts, so precision and recall do not move                                               | 58% → 66% (High 179 → 148) |
| **Header cells are slots** (`candidates/rules.ts` `isTableSlot`): a `th`, `columnheader` or `rowheader` is a piece of its header row even where the pointer starts (sorting is the table's behaviour); a clickable data cell (a calendar day) still stays                                                                       | → 67%                      |
| **A class naming a generic landmark's kind names it** (`naming/rules.ts`): a `navigation` or `region` landmark whose class holds another layout or navigation word (`nav.navbar`, `section.promo-banner`) is named by the class rule, not "Navigation" or "Section" (`GENERIC_LANDMARK_WORDS`)                                  | → 67% (Navbar accepted)    |
| **Per-instance test ids** (`naming/subject.ts`, `rules.ts`): a test id at least half the instances share names the component strongly; ids that differ per instance (`filter-option-label-discount-select`) name it weakly, by the words all of them share, after the class rules. Before, one instance's id won alphabetically | → 68%                      |
| **Computer text in a line** (`rules.ts` `isComputerText`): `code`, `kbd`, `samp` and `var` laid out inline are typography, painted or not, inside a sentence or not; a code block (a `pre`, laid out as a block) stays                                                                                                          | → 69%                      |
| **Blocks of type** (`text-flow.ts` `isTypesetBlock`): an unpainted box holding a heading or paragraph and otherwise only unpainted text elements (a card's title row, a heading and its lede) is typography; a semantic unit, a custom element, a declared unit or anything to click is not                                     | → 70%                      |
| **A run of CSS dots is a dot indicator** (`fingerprint/atomic.ts`): three or more identical round painted empty boxes, no text, are `dot-indicator` (named DotIndicator), not a rating of icons                                                                                                                                 | → 71%                      |

Tried and not kept: reweighting confidence (cohesion's 0.10 to `semantic`) lifted names as much
but dropped 50 components below `minConfidence`, 8 of them matched, so it would have cost recall;
the gate moves the same components to Medium without cutting any. `minConfidence` was not swept
again: the gate changes bands, not scores, and the other rules only remove candidates.

**Before and after** (engine 0.9.0 → 0.10.0, AI-reviewed labels, settings unchanged; look 1):

| group              | macro P       | macro R       | macro F1      | macro ARI     | micro P       | micro R       | micro F1      | micro ARI     |
| ------------------ | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| all 24 pages       | 0.827 → 0.833 | 0.789 → 0.786 | 0.800 → 0.801 | 0.693 → 0.695 | 0.821 → 0.826 | 0.785 → 0.783 | 0.802 → 0.804 | 0.893 → 0.894 |
| tuning (14)        | 0.867 → 0.876 | 0.800 → 0.795 | 0.829 → 0.829 | 0.733 → 0.736 | 0.866 → 0.875 | 0.811 → 0.809 | 0.838 → 0.840 | 0.943 → 0.944 |
| held-out (6)       | 0.792 → 0.792 | 0.783 → 0.783 | 0.782 → 0.782 | 0.694 → 0.694 | 0.770 → 0.770 | 0.750 → 0.750 | 0.760 → 0.760 | 0.582 → 0.582 |
| fresh held-out (4) | 0.742 → 0.744 | 0.759 → 0.758 | 0.728 → 0.729 | 0.551 → 0.551 | 0.724 → 0.726 | 0.731 → 0.729 | 0.728 → 0.728 | 0.447 → 0.447 |
| 20 baseline pages  | 0.845 → 0.851 | 0.795 → 0.791 | 0.815 → 0.815 | –             | –             | –             | –             | –             |
| §10 target         | ≥ 0.80        | ≥ 0.70        |               |               |               |               |               |               |

| group              | High      | High matched | High names / all | High names / matched | §10: accepted (reviewed), ≥ 60% | names µ / M        |
| ------------------ | --------- | ------------ | ---------------- | -------------------- | ------------------------------- | ------------------ |
| all 24 pages       | 298 → 229 | 71% → 77%    | 46% → 56%        | 65% → 73%            | 56% → **67%**                   | 54 / 53 → 55 / 54% |
| tuning (14)        | 179 → 141 | 70% → 76%    | 48% → 59%        | 69% → 78%            | 58% → **71%**                   | 58 / 58 → 59 / 59% |
| held-out (6)       | 62 → 49   | 74% → 80%    | 40% → 51%        | 54% → 64%            | 48% → **60%**                   | 43 / 42 → 43 / 42% |
| fresh held-out (4) | 57 → 39   | 70% → 77%    | 46% → 51%        | 65% → 67%            | 56% → **62%**                   | 55 / 53 → 55 / 53% |

Against the §10 targets on these AI-reviewed labels: the High name rate is met on every set (67%
overall; held-out 60%, 29 of 48 reviewed, with no margin); precision is met on the 20 pages, the
tuning and the held-out sets, not on the fresh set (0.744); recall is met everywhere. Most of the
gain is High being narrower and more often right, not better names: High shrank by 23% and a larger
share of it matches a label (71% → 77%); names over matched High rose 65% → 73%, partly because the
gate took out guessed names. "names µ / M" over every matched component, whatever its band, barely
moved (54% → 55%): the engine names its components about as before. 6 High components are
unreviewed (2 with stale verdicts).

Per page (F1): docs-python 0.543 → 0.533, the only drop over 0.003: its 17 inline-code nodes are
no longer predicted, and B-cubed over the union of nodes counted each as a recalled singleton
(precision 0.668 → 0.698, recall 0.458 → 0.431, every labelled component's recall unchanged).
dash-vuestic +0.008, saas-stripe +0.007; every other page within ±0.003.

**Why the fresh set's precision lags** (0.744, from look 1's error lists, not chased). Its gap is
mostly two pages, news-verge (P 0.541) and docs-react (0.706). news-verge's noise is a
109-instance cluster of links named Button, 22 meta rows (share, comment count, bookmark) and a
merge of three story-card layouts into one cluster; docs-react's is code-editor lines
(`div.cm-line` of spans and breaks), headings with their anchor links, and sidebar items split from
their links. None of these is among the tuning pages' rejected High components, and the rules
above barely touch them (+0.002). They are site structures the tuning set lacks, as task 19 found
("Engine 0.8 results").

**Bench** (`pnpm bench`, median of 5 runs, against `fixtures/bench/reference.json`): 5,056
elements 656 ms (budget 2,000), 20,045 elements 1,145 ms (budget 6,000); every corpus page within
its budget (largest news-verge 2,798 ms of 6,000, almost all page capture); no scan-attributable
main-thread task over 50 ms on the page or in the panel. The new facts are one cached pass per
tree (`typesetNodes`) or read per candidate. The run built the engine before the self-review's
last restructure, whose output is identical on all 24 pages.

### Engine 0.9 results (AI-reviewed labels)

Task 22 made the engine follow the labelling convention's tightest-box rule and looked for the
pieces task 21 said it still missed. Everything was diagnosed and tuned on the 14 tuning pages;
the held-out and fresh held-out sets were looked at twice (`docs/labelling.md`). The baseline is
engine 0.8.0 on the AI-reviewed labels (macro F1 0.746); after the task, with the user's go-ahead,
it was re-recorded at engine 0.9.0 (macro F1 0.800). These labels were reviewed by an AI pass,
not a person: the numbers are not §10 gate results.

**Diagnosis (engine 0.8.0, tuning pages).** 399 predicted instances on 13 of the 14 pages sat on a
wrapper with exactly one labelled node inside it. 358 of them were unpainted list items around one
link or button, most of them the boxes the user's Q4 decision moved the labels off:

| page                | predicted wrapper → labelled child                                            | instances |
| ------------------- | ----------------------------------------------------------------------------- | --------- |
| docs-svelte         | sidebar `li` → SidebarLink `a`                                                | 88        |
| shop-books-toscrape | category `li` → CategoryNavItem `a`                                           | 50        |
| saas-stripe         | logo `li` → LogoItem `a` (30); carousel `li` → CaseStudyCard `a`, one box (8) | 38        |
| news-bbc            | footer `li` → FooterNavLink, LegalLink (27); ranked `li` → RankedStory (15)   | 42        |
| docs-angular        | footer `li` → FooterLink (24); sidebar `li` → SidebarItem (17)                | 41        |
| saas-linear         | footer `li` → FooterLink (34); nav `li` → Button (1)                          | 35        |
| news-npr            | footer `li` → FooterLink (24), NavItem (5), PillLink (3), PlayerLink (2)      | 34        |
| dash-adminlte       | sidebar `li` → SidebarNavItem `a`                                             | 18        |
| saas-nuxt           | nav `li` → NavItem (6); file `li` → FileTreeItem `button` (2)                 | 8         |
| shop-gymshark       | pagination `li` → PageLink `a`                                                | 4         |

The other 41 sit on other wrappers: saas-linear's bare `div` around each feature button (10)
is a frame and now yields; a panel around a tag, or a vuestic sidebar group holding its collapsed
body, holds more than the labelled child and is left alone.

The missed kinds were mostly not detection misses on the tuning pages:

- **Text-only tags:** news-bbc's CategoryTag (17 of 17) and shop-gymshark's Tag (120 of 120) were
  already predicted, through their classes, but named Badge.
- **Indicator dots:** no tuning page labels a dot. Its round painted empty boxes are a chip's face
  (saas-linear, 9), a carousel pager (news-npr, 15), one notification dot (dash-mui) and square
  legend marks (dash-vuestic, 4), all unlabelled; they set the rule's exclusions. dash-tabler's
  StatusDot (fresh) is the case it is for.
- **Custom checkboxes:** dash-mui's 21 were predicted but named `MuidatagridCheckboxInput`.
  dash-adminlte's 6 were missed: the input is hidden and the box is the `::before` of an empty
  `label` where the pointer starts.
- **Carousel arrows:** news-npr's CarouselArrow (3 of 3) is predicted; arrows are no tuning miss,
  so no rule was added (news-verge's GalleryArrow stays merged with its copy-link buttons).

**Changes**, each a general rule with unit tests (tuning macro F1 is the running total):

| change                                                                                                                                                                                                                                                                                                                                                                      | tuning                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **The tightest box** (`candidates/tightest-box.ts`): a candidate that is an unpainted frame (no background, border or shadow; padding and rounded corners alone draw nothing) around one link, button or painted box, bigger than that child, is reported as the child, down a chain of such frames. Grouping, naming, confidence and the highlight then all read the child | F1 0.744 → 0.820                                           |
| A frame the same size as its child stays: a list item and the painted link filling it are one box, and the tuning labels put it on the list item 85 times in 93                                                                                                                                                                                                             | F1 → 0.829 (after look 1)                                  |
| **Indicator dots** (`rules.ts` `isIndicatorDot`): a round painted empty box of at most 16 px beside words, not on a painted chip, is no decoration and reads as a badge. **Controls drawn in CSS** (`isDrawnControl`): an empty box of at least 12 px where the pointer starts (an empty `label`, or a painted box) is an icon control                                      | F1 −0.001 (dash-adminlte −0.004: the label question below) |
| **Declared names** (`naming/rules.ts`): a unit its class or test id declares is called by the declared noun (`MuiCheckbox-root` → Checkbox, `MetaDataTagStyled` → Tag), read in the author's spelling so a fused prefix still splits                                                                                                                                        | High names accepted 57% → 59%                              |

`minConfidence` was swept on the tuning pages (macro F1 0.812 at 0.5, 0.819 at 0.6, 0.818 at 0.65,
0.798 at 0.7) and stays 0.6. Pseudo-elements are still not captured: the corpus snapshots are
frozen (the labels point at their node ids), so a new snapshot fact could not be measured, and
the one corpus case is caught from structure. A checkbox drawn by the `::before` of an empty,
unpainted `span` inside a text label is still missed.

**Before and after** (engine 0.8.0 → 0.9.0, AI-reviewed labels, settings unchanged; look 2):

| group              | macro P       | macro R       | macro F1      | macro ARI     | micro P       | micro R       | micro F1      | micro ARI     |
| ------------------ | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| all 24 pages       | 0.770 → 0.827 | 0.735 → 0.789 | 0.746 → 0.800 | 0.549 → 0.693 | 0.772 → 0.821 | 0.740 → 0.785 | 0.756 → 0.802 | 0.848 → 0.893 |
| tuning (14)        | 0.774 → 0.867 | 0.720 → 0.800 | 0.744 → 0.829 | 0.503 → 0.733 | 0.795 → 0.866 | 0.754 → 0.811 | 0.774 → 0.838 | 0.896 → 0.943 |
| held-out (6)       | 0.785 → 0.792 | 0.766 → 0.783 | 0.771 → 0.782 | 0.664 → 0.694 | 0.756 → 0.770 | 0.723 → 0.750 | 0.739 → 0.760 | 0.514 → 0.582 |
| fresh held-out (4) | 0.732 → 0.742 | 0.739 → 0.759 | 0.714 → 0.728 | 0.538 → 0.551 | 0.709 → 0.724 | 0.708 → 0.731 | 0.708 → 0.728 | 0.431 → 0.447 |
| 20 baseline pages  | 0.778 → 0.845 | 0.734 → 0.795 | 0.752 → 0.815 | –             | –             | –             | –             | –             |
| §10 target         | ≥ 0.80        | ≥ 0.70        |               |               |               |               |               |               |

| group              | High      | High matched | High names / all | High names / matched | §10: accepted (reviewed), ≥ 60% | names µ / M        |
| ------------------ | --------- | ------------ | ---------------- | -------------------- | ------------------------------- | ------------------ |
| all 24 pages       | 297 → 298 | 68% → 71%    | 44% → 46%        | 64% → 65%            | 54% → **56%**                   | 52 / 52 → 54 / 53% |
| tuning (14)        | 178 → 179 | 68% → 70%    | 46% → 48%        | 67% → 69%            | 56% → **58%**                   | 56 / 58 → 58 / 58% |
| held-out (6)       | 65 → 62   | 69% → 74%    | 38% → 40%        | 56% → 54%            | 46% → **48%**                   | 41 / 40 → 43 / 42% |
| fresh held-out (4) | 54 → 57   | 67% → 70%    | 44% → 46%        | 67% → 65%            | 56% → **56%**                   | 55 / 52 → 55 / 53% |

The 20-page row is the mean of the per-page table (the eval prints no such group). Against the
§10 targets on these AI-reviewed labels: precision is met on the 20 pages, the tuning and the
held-out sets, not on the fresh set (0.742); recall is met everywhere; the High name rate (56%) is
not. High did not flood: one more High component overall, and a larger share of High matches a
label. 12 High components are unreviewed (new since the AI pass's verdicts) and 5 verdicts are stale.

Per page (F1, before → after): docs-svelte 0.562 → 0.934, shop-books-toscrape 0.705 → 0.979,
news-bbc 0.730 → 0.901, docs-angular 0.695 → 0.821, saas-linear 0.675 → 0.757, saas-stripe 0.737
→ 0.792, news-npr 0.745 → 0.794, shop-allbirds 0.681 → 0.730, dash-adminlte 0.770 → 0.801,
saas-nuxt 0.727 → 0.756, news-verge 0.606 → 0.634, dash-tabler 0.625 → 0.644; ten pages moved by
under 0.011, and no page fell by more than 0.0004. Look 1 had one regression, shop-scrapeme-woo
0.915 → 0.793, from moving same-size page-number items to their links; the same-size rule above
came from the tuning pages' labels and brought it back to 0.915.

**Bench** (`pnpm bench`, median of 5 runs, against `fixtures/bench/reference.json`): 5,056
elements 652 ms (budget 2,000), 20,045 elements 1,125 ms (budget 6,000); every corpus page within
its budget (largest news-verge 2,771 ms of 6,000, almost all page capture); no scan-attributable
main-thread task over 50 ms on the page or in the panel. The new facts are read once per node
(`holdsWords` is one cached pass per tree) and the tightest box only for candidates.

**Label questions** (logged in `docs/labelling.md`, labels unchanged): the eval merges a same-size
wrapper and its child only when the wrapper has no role, so a list item and the link filling it are
two nodes, and the corpus labels such pairs on either side; and dash-adminlte's Checkbox is
labelled on its `div.icheck-primary` wrapper while the pointer starts on the `label` inside it,
which the engine now reports.

### Engine 0.8 results (draft labels)

Task 19 diagnosed why the fresh held-out pages lag, then worked on what High predicts and how it
is named. Before any change the baseline was re-recorded at engine 0.7.0 (macro F1 0.763, 24
pages), with the user's go-ahead.

**Why the fresh pages lagged (engine 0.7.0, fresh look 1).** Each row splits a page's B-cubed loss
(1 − P, 1 − R) into the clusters that cause it, then into engine causes (a class of page structure
the engine misreads) and label causes (depth or granularity a reviewer should settle;
`docs/label-review-guide.md`, "Found by task 19").

| page          | P → loss | engine causes (share of the loss)                                                                                     | label causes                                                       | R → loss | engine causes                                                         | label causes                                    |
| ------------- | -------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------- | --------------------------------------------------------------------- | ----------------------------------------------- |
| saas-supabase | 0.615    | icon tiles (`div(svg)` ×60) and their rows (×20) in the storage mock-up: 0.307 of 0.385                               | the mock-up is unlabelled by the draft's own call (the same nodes) | 0.919    | Button split by its header copies 0.027                               | –                                               |
| docs-react    | 0.447    | code-editor lines (`div.cm-line` ×101, blank lines ×10): 0.424 of 0.553; padded headings with anchor links ×11: 0.039 | –                                                                  | 0.903    | SandpackButton split 0.029, FileTab not found 0.016                   | –                                               |
| news-verge    | 0.658    | headline links underlined with a `box-shadow` read as boxed links (×109, High): 0.211 of 0.342                        | –                                                                  | 0.551    | story-card layouts split or merged 0.07; GalleryArrow merged 0.002    | Timestamp, CommentCount, Avatar: 0.307 of 0.449 |
| dash-tabler   | 0.916    | –                                                                                                                     | –                                                                  | 0.470    | avatars drawn as CSS backgrounds (×52) 0.173, status dots (×13) 0.041 | TableRow over five tables 0.087, Flag ×8 0.024  |

Precision lagged for engine reasons on three pages, each a structure the tuning set barely has: code
editors written line by line (only saas-linear's code window), icon tiles in a product mock-up,
underlines drawn as shadows (none), and headings padded for an anchor link (none). Recall lagged
on news-verge mostly for label reasons (meta-line pieces the convention does not cover) and on
dash-tabler mostly for engine reasons: Tabler draws avatars as `span`s with a background image and
status dots as empty `.badge`s, which the engine read as decoration. No tuning page draws avatars
this way. Adding tuning pages with these structures (a docs page with a live code editor, a news
page with shadow underlines, a Tabler-style dashboard) is proposed as a separate task.

**Unmatched High on the tuning pages (engine 0.7.0).** 58 of 176: 32 pieces inside a labelled
component (footer columns, column headers, card titles, units of drawn mock-ups, and controls the
drafts left out), 9 one-off regions (labels are optional for single instances), 9 outside every
label (ads, a consent banner, docs-python's inline code: 94 nodes), and 8 splits. Two- and
three-instance High components match only 15 of 35, but no structural rule separates their noise
from the real controls among them. The one large engine-side class, inline code read as components,
is the inline-code change below, which the metric rejected.

Each change is a general rule with a unit test. Tuning effects are macro F1 or names on the tuning
runs; held-out and fresh effects are from look 2, each change switched off with the others on.

| change                                                                                                                                                                                     | tuning                                      | held-out  | fresh                 | kept                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- | --------- | --------------------- | -------------------- |
| A line of words: a generic, unpainted block of inline phrasing and line breaks is text (`candidates/text-flow.ts` `isTextLine`)                                                            | F1 +0.001 (saas-linear +0.010)              | F1 +0.000 | F1 +0.043             | yes                  |
| Icon tiles: a painted box around one icon, with no text and nothing to click, is how the icon is drawn (`candidates/graphics.ts`, `rules.ts`)                                              | F1 +0.000                                   | F1 +0.000 | F1 +0.027             | yes                  |
| Pictures and dots: an empty box with a background image is a picture (round: an avatar; otherwise lone media), and one its author names an indicator is no decoration                      | F1 +0.000                                   | F1 +0.000 | F1 +0.005             | yes                  |
| Navigations named by placement: a label that only ranks the region ("main", "primary navigation") names nothing; a nav at a side is a Sidebar, across the top a Navbar (`naming/rules.ts`) | names µ +2, High named/matched 66% → 69%    | names +0  | names µ +2, 66% → 69% | yes                  |
| Stat cards: a box showing one figure in display type (`FIGURE_MIN_FONT_PX` 24) beside words, no picture or price                                                                           | names µ +1 (dash-adminlte, dash-mui)        | names +0  | names +0              | yes                  |
| Card links: a boxed link around a heading is named by its content (Card), not Button                                                                                                       | names µ +1 (docs-angular)                   | names +0  | names µ +2            | yes                  |
| Inline code, keys and unpainted headings read as typography                                                                                                                                | F1 −0.001 (docs-python P +0.029, F1 −0.010) | F1 +0.003 | F1 −0.006             | reverted: fresh fell |
| A shadow on an inline element read as a text decoration, not a box                                                                                                                         | F1 +0.000                                   | F1 +0.000 | F1 −0.009 (P +0.045)  | reverted: fresh fell |

**The union-recall effect.** The eval scores B-cubed over the union of labelled and predicted
nodes, so an unlabelled node the engine predicts counts as perfectly recalled, and a labelled node it
misses as perfectly precise. Removing unlabelled noise therefore lowers recall even when no
labelled node moves. Treating code-only cross-reference links as text too would have taken
docs-python from P 0.668 to 0.884, with recall 0.458 → 0.279 (F1 −0.119), while recall over the
labelled nodes alone stayed 0.146. The two reverted changes fell on the fresh set for the same
reason. Scoring precision over predicted nodes and recall over labelled ones would judge such
changes fairly, but it moves every score (tuning macro P 0.827 → 0.766, R 0.766 → 0.678 under 0.7.0),
so it is proposed as its own task rather than changed here.

**Still missed:** news-verge GalleryArrow (a 74 × 60 padded icon button merged with 16 × 16 copy-link
buttons; only size and padding tell them apart, and the draft labels join icon buttons of several
sizes as variants, as on saas-linear), and dash-adminlte's Checkbox, whose box is a `::before`
pseudo-element. Recording pseudo-elements needs a new snapshot version and a recapture, which
changes the labelled snapshot's hash, so it waits for a task that may recapture.

**Precision gate.** Look 2 swept `minConfidence` with every change on: held-out 0.802 / 0.776 at
0.6, 0.810 / 0.770 at 0.65, 0.821 / 0.746 at 0.7 (macro P / R); fresh 0.826 / 0.637, 0.849 / 0.619,
0.875 / 0.575. The fresh set's recall is below 0.70 at every cut, so the default stays 0.6. With
the two changes reverted the engine is at 0.795 / 0.778 (held-out) and 0.768 / 0.696 (fresh): the
gate does not hold on either held-out set.

| macro, 0.7.0 → 0.8.0 | P             | R             | F1            | ARI           | High      | High matched | High names / all | High names / matched | names µ / M        |
| -------------------- | ------------- | ------------- | ------------- | ------------- | --------- | ------------ | ---------------- | -------------------- | ------------------ |
| all 24               | 0.791 → 0.810 | 0.760 → 0.757 | 0.763 → 0.776 | 0.599 → 0.636 | 294 → 297 | 67% → 67%    | 43% → 45%        | 64% → 67%            | 52 / 51 → 55 / 54% |
| tuning (14)          | 0.827 → 0.829 | 0.766 → 0.765 | 0.791 → 0.792 | 0.650 → 0.651 | 176 → 178 | 67% → 67%    | 44% → 47%        | 66% → 71%            | 55 / 54 → 59 / 59% |
| held-out (6)         | 0.794 → 0.795 | 0.778 → 0.778 | 0.781 → 0.781 | 0.676 → 0.676 | 65 → 65   | 68% → 68%    | 40% → 40%        | 59% → 59%            | 44 / 43 → 44 / 43% |
| fresh held-out (4)   | 0.659 → 0.768 | 0.711 → 0.696 | 0.639 → 0.713 | 0.306 → 0.524 | 53 → 54   | 64% → 67%    | 40% → 44%        | 62% → 67%            | 51 / 49 → 56 / 53% |

Per page, only these changed (F1, before → after): saas-linear 0.735 → 0.745, saas-tailwindcss
0.749 → 0.749 (P +0.002), saas-supabase 0.737 → 0.845 (P 0.615 → 0.800), docs-react 0.599 → 0.766
(P 0.447 → 0.699), dash-tabler 0.621 → 0.640 (R 0.470 → 0.492; matched 17 → 18). Names rose on
docs-python (83% → 100%), docs-angular (38% → 54%), docs-svelte (50% → 67%), dash-adminlte (56% →
61%), dash-mui (31% → 38%), saas-supabase (43% → 50%) and docs-react (42% → 50%). The regression
rule holds against the 0.7.0 baseline: macro F1 +0.013, no page down.

High match is unchanged where it was measured before (67%, 68%) and up on the fresh set (64% →
67%); names over all High rose on the tuning and fresh sets (44% → 47%, 40% → 44%) and stayed on
the held-out set (40%). The held-out set does not confirm a gain: its pages have no structure the
kept changes read, and its one gain (+0.003) came from the reverted inline-code change.

**Bench** (`pnpm bench`, main then this branch in the same session, median of 5 runs; engine ms,
the middle term of each page's scan): every page stays within its §10 budget, with no
scan-attributable task over 50 ms on either. The largest pages: docs-python 34 → 59 ms engine
(661 → 662 ms in all, budget 6,000), saas-supabase 8 → 17 ms (1,177 → 1,120), news-verge 19 → 42
ms (2,805 → 2,801), dash-tabler 10 → 30 ms (454 → 497). The text-line and icon-tile facts are read
once per node. shop-gymshark's total moved most (618 → 921 ms, budget 6,000), almost all of it in
the page capture (327 → 490 ms), which the engine does not touch: a live-site variation.

### Engine 0.7 results (draft labels)

Task 18 worked on three kinds of grouping error. Each was diagnosed on the 14 tuning pages. The
held-out misses that prompted the task (news-verge GalleryArrow, dash-tabler StatusDot) only named
the kinds of miss to look for.

1. **Small repeated controls the engine never proposed.**
   - news-bbc's CategoryTag is an unboxed link the site names `MetaDataTagStyled` (test id
     `card-metadata-tag`).
   - dash-mui's Checkbox is a `span` box with a pointer cursor and an SVG, and no role.
   - MUI's Chip and gymshark's Tag hold their words in a child `span`, which the badge rule (text
     in the box itself) missed.
2. **Noise beside real components.** A span of a few emphasised words counted as a group of
   parts and became a component of its own (dash-vuestic `Block div(span, span)`).
3. **Different card layouts merged** (news-npr, news-techcrunch). One class with a layout modifier
   and the same parts, but the image is on top in one layout and beside the text in the other.

Each change is a general rule with a unit test. Its effect is macro F1 with the change switched
off and every other change on. Tuning effects come from the tuning runs. Held-out and fresh
effects come from look 2 (`docs/labelling.md`).

| change                                                                                                                                                                                                                        | tuning F1 | held-out F1 | fresh F1 | kept                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------: | ----------: | -------: | -------------------------------------------------- |
| Small controls: declared controls and indicators (the author's head word), boxed icons where the pointer cursor starts, chips with their text in a label (`fingerprint/declared-kind.ts`, `atomic.ts`, `candidates/rules.ts`) |    +0.017 |      +0.000 |   +0.000 | yes                                                |
| Parts counted without the words of the node's text (`candidates/text-content.ts`, `select.ts`)                                                                                                                                |    +0.000 |           – |        – | yes (docs-python +0.006; noise groups gone)        |
| Arrangement in similarity, `arrangementWeight` 0.3 (`fingerprint/arrangement.ts`, `similarity/atom-similarity.ts`)                                                                                                            |    +0.003 |      +0.014 |   −0.002 | yes, judgement call                                |
| Inline words read as text content, not structure                                                                                                                                                                              |    +0.004 |      +0.003 |   −0.004 | reverted: fresh fell (docs-react −0.011)           |
| `mergeThreshold` 0.85 → 0.8                                                                                                                                                                                                   |    +0.006 |      −0.012 |   +0.005 | reverted: held-out fell (shop-scrapeme-woo −0.029) |

The arrangement signal is kept although the fresh set falls by 0.002. The held-out set gains 0.014, from news-techcrunch
+0.035 and shop-allbirds +0.026, the same card-layout merges the rule targets on the tuning pages.

**Split/merge trade-off.** Arrangement separates layouts that structure, style and class could
not. Raising its weight trades merges for splits.

| `arrangementWeight` (tuning) | 0     | 0.15  | 0.3   | 0.45  |
| ---------------------------- | ----- | ----- | ----- | ----- |
| macro P                      | 0.820 | 0.827 | 0.827 | 0.830 |
| macro F1                     | 0.786 | 0.790 | 0.791 | 0.792 |

0.3, the style weight, was chosen before the held-out look. The tuning curve is flat above 0.15
and there was no held-out evidence for going higher. Lowering `mergeThreshold` instead merges more
look-alikes. On the tuning pages that repairs splits (F1 +0.006), but on the held-out set it
merges different components (−0.012), so it stays at 0.85.

**Precision gate.** A default `minConfidence` above 0.6 needed P ≥ 0.80 with R ≥ 0.70 on both
held-out sets. The held-out set meets it from 0.65 (0.802 / 0.771 / 0.781). The fresh set never
does: 0.670 / 0.701 / 0.638 at 0.65 and 0.693 / 0.668 / 0.628 at 0.7. The default stays 0.6.

| macro, 0.6.0 → 0.7.0 | P             | R             | F1            | ARI           | High      | High matched | High names / all | High names / matched | names µ / M        |
| -------------------- | ------------- | ------------- | ------------- | ------------- | --------- | ------------ | ---------------- | -------------------- | ------------------ |
| all 24               | 0.776 → 0.791 | 0.740 → 0.760 | 0.742 → 0.763 | 0.552 → 0.599 | 289 → 294 | 66% → 67%    | 43% → 43%        | 65% → 64%            | 52 / 51 → 52 / 51% |
| tuning (14)          | 0.820 → 0.827 | 0.730 → 0.766 | 0.767 → 0.791 | 0.606 → 0.650 | 175 → 176 | 66% → 67%    | 45% → 44%        | 68% → 66%            | 55 / 55 → 55 / 54% |
| held-out (6)         | 0.748 → 0.794 | 0.781 → 0.778 | 0.751 → 0.781 | 0.589 → 0.676 | 64 → 65   | 67% → 68%    | 41% → 40%        | 60% → 59%            | 43 / 42 → 44 / 43% |
| fresh held-out (4)   | 0.661 → 0.659 | 0.710 → 0.711 | 0.640 → 0.639 | 0.309 → 0.306 | 50 → 53   | 64% → 64%    | 40% → 40%        | 63% → 62%            | 53 / 51 → 51 / 49% |

Per page (macro scores, before → after):

| page                | split          | P             | R             | F1            | ΔF1    | ARI             | matched       | names     |
| ------------------- | -------------- | ------------- | ------------- | ------------- | ------ | --------------- | ------------- | --------- |
| shop-books-toscrape | tuning         | 1.000 → 1.000 | 0.992 → 0.992 | 0.996 → 0.996 | +0.000 | 1.000 → 1.000   | 5/10 → 5/10   | 80% → 80% |
| shop-scrapeme-woo   | held-out       | 0.945 → 0.945 | 0.887 → 0.887 | 0.915 → 0.915 | +0.000 | 0.896 → 0.896   | 11/12 → 11/12 | 64% → 64% |
| shop-allbirds       | held-out       | 0.777 → 0.784 | 0.614 → 0.653 | 0.686 → 0.713 | +0.027 | 0.250 → 0.288   | 11/20 → 11/20 | 45% → 45% |
| shop-gymshark       | tuning         | 0.960 → 0.960 | 0.718 → 0.825 | 0.822 → 0.887 | +0.065 | 0.918 → 0.955   | 11/21 → 12/21 | 55% → 58% |
| saas-linear         | tuning         | 0.649 → 0.651 | 0.826 → 0.843 | 0.727 → 0.735 | +0.008 | 0.723 → 0.741   | 14/17 → 14/17 | 64% → 64% |
| saas-nuxt           | tuning         | 0.743 → 0.737 | 0.730 → 0.730 | 0.736 → 0.734 | -0.002 | 0.380 → 0.378   | 12/16 → 11/16 | 50% → 55% |
| saas-stripe         | tuning         | 0.777 → 0.782 | 0.811 → 0.808 | 0.794 → 0.795 | +0.001 | 0.915 → 0.915   | 19/26 → 19/26 | 53% → 53% |
| saas-tailwindcss    | held-out       | 0.497 → 0.645 | 0.915 → 0.892 | 0.644 → 0.749 | +0.105 | 0.470 → 0.791   | 10/14 → 9/14  | 20% → 22% |
| docs-python         | tuning         | 0.673 → 0.668 | 0.438 → 0.458 | 0.530 → 0.543 | +0.013 | -0.045 → -0.022 | 6/13 → 6/13   | 83% → 83% |
| docs-vue            | held-out       | 0.841 → 0.841 | 0.868 → 0.868 | 0.854 → 0.854 | +0.000 | 0.957 → 0.957   | 9/13 → 9/13   | 44% → 44% |
| docs-angular        | tuning         | 0.943 → 0.943 | 0.720 → 0.717 | 0.816 → 0.815 | -0.001 | 0.610 → 0.610   | 13/19 → 13/19 | 38% → 38% |
| docs-svelte         | tuning         | 0.570 → 0.570 | 0.538 → 0.554 | 0.553 → 0.562 | +0.009 | -0.214 → -0.209 | 6/12 → 6/12   | 50% → 50% |
| news-hn             | tuning         | 0.991 → 1.000 | 0.873 → 0.870 | 0.928 → 0.931 | +0.003 | 0.973 → 0.973   | 3/7 → 3/7     | 0% → 0%   |
| news-bbc            | tuning         | 0.766 → 0.757 | 0.715 → 0.838 | 0.740 → 0.795 | +0.055 | 0.575 → 0.706   | 9/15 → 11/15  | 89% → 73% |
| news-npr            | tuning         | 0.827 → 0.909 | 0.709 → 0.704 | 0.764 → 0.794 | +0.030 | 0.613 → 0.705   | 17/23 → 17/23 | 59% → 59% |
| news-techcrunch     | held-out       | 0.575 → 0.696 | 0.690 → 0.631 | 0.627 → 0.662 | +0.035 | 0.334 → 0.479   | 10/16 → 10/16 | 30% → 30% |
| dash-adminlte       | tuning         | 0.918 → 0.918 | 0.795 → 0.803 | 0.852 → 0.857 | +0.005 | 0.903 → 0.904   | 18/26 → 18/26 | 56% → 56% |
| dash-shadcn         | held-out       | 0.852 → 0.856 | 0.713 → 0.737 | 0.776 → 0.792 | +0.016 | 0.626 → 0.643   | 14/19 → 14/19 | 50% → 50% |
| dash-mui            | tuning         | 0.905 → 0.905 | 0.621 → 0.852 | 0.737 → 0.878 | +0.141 | 0.570 → 0.875   | 11/22 → 13/22 | 27% → 31% |
| dash-vuestic        | tuning         | 0.758 → 0.782 | 0.738 → 0.725 | 0.747 → 0.752 | +0.005 | 0.560 → 0.575   | 8/18 → 8/18   | 63% → 63% |
| saas-supabase       | fresh-held-out | 0.619 → 0.615 | 0.919 → 0.919 | 0.740 → 0.737 | -0.003 | 0.630 → 0.629   | 14/19 → 14/19 | 43% → 43% |
| docs-react          | fresh-held-out | 0.449 → 0.447 | 0.902 → 0.903 | 0.599 → 0.599 | +0.000 | 0.112 → 0.112   | 12/18 → 12/18 | 42% → 42% |
| news-verge          | fresh-held-out | 0.663 → 0.658 | 0.544 → 0.551 | 0.598 → 0.599 | +0.001 | 0.072 → 0.061   | 8/24 → 10/24  | 50% → 40% |
| dash-tabler         | fresh-held-out | 0.914 → 0.916 | 0.474 → 0.470 | 0.624 → 0.621 | -0.003 | 0.423 → 0.422   | 17/32 → 17/32 | 71% → 71% |

- **Found now:** news-bbc CategoryTag, dash-mui Checkbox and Chip, and gymshark Tag. dash-mui
  +0.141, news-bbc +0.055 and gymshark +0.065, all from recall.
- **Merges gone:** news-npr and news-techcrunch card layouts, and saas-tailwindcss on the
  held-out set (+0.105), all from precision.
- **Still missed:**
  - dash-adminlte Checkbox: its box is a `::before` pseudo-element, which the snapshot does not
    record (`docs/label-review-guide.md`).
  - dash-tabler StatusDot: not detected. It was not diagnosed, since the fresh set is not used for tuning.
  - news-verge GalleryArrow: still in one cluster with CopyLinkButton (both a button holding one
    SVG).
    The fresh set is no better, and no fresh look remains for this task.
- **Names:** news-bbc's names fall 89% → 73% because two more components are matched and named
  less well. The overall name rate is flat at 52% / 51%.

Bench (`pnpm bench`, `main` then the branch, same session): synthetic 5k 650 → 683 ms, 20k
1,115 → 1,173 ms (analyse 325 → 361 ms), corpus pages within ±12% and all within budget. No
scan-attributable task over 50 ms on the page or in the panel.

### Engine 0.6 results (draft labels)

Task 16 made High confidence mean "a real component". Under 0.5.0 only 46% of the 422 High
components matched a labelled one (plan §6.8 asks ≥ 90%), which capped names over all High near
27% (§10 asks ≥ 60%). The 140 unmatched High components of the tuning pages, classified against
the labels (the error report's merges, splits and noise, plus where each instance sits):

| category (tuning pages) | engine noise | sub-part of a labelled component | merge | split | missed by the drafts? | total |
| ----------------------- | -----------: | -------------------------------: | ----: | ----: | --------------------: | ----: |
| e-commerce (2)          |            2 |                                9 |     0 |     1 |                     0 |    12 |
| SaaS (3)                |            8 |                               35 |     0 |     6 |                     8 |    57 |
| docs (3)                |            4 |                               14 |     0 |     5 |                     0 |    23 |
| news (3)                |           10 |                               10 |     1 |     3 |                     3 |    27 |
| dashboard (3)           |            4 |                               14 |     0 |     3 |                     0 |    21 |
| all 14                  |           28 |                               82 |     1 |    18 |                    11 |   140 |

- **Noise (28):** the `main` landmark on 10 pages, section and carousel regions holding other
  components, ad slots, inline cross-reference links (docs-python `Internal`, 77 instances).
- **Sub-parts (82):** a piece reported beside its labelled parent: 12 landmarks inside a
  landmark (the header's nav), 26 controls, inputs and badges inside one kind of card, 4 table
  rows and headers, and the rest blocks one per card (an issue card's image header, a chart
  card's title row) whose parent the engine splits into several clusters, so the parts rule
  cannot fold them.
- **Splits (18):** fragments of one labelled component (`FacetedListItem` to `FacetedListItem4`,
  `Button2`): look-alikes the rules could tell apart only by a number.
- **Missed by the drafts (11):** listed in `docs/label-review-guide.md`, not fitted.

The fixes, each a general rule with a unit test:

1. **The `main` content area is not a component** (`isRegionLandmark`): one per page, it holds the
   components. Naming still reads it as context.
2. **A landmark inside a landmark is its part** (`parts.ts`): the header's navigation.
3. **Standalone** (`standalone.ts`), a new confidence input: the share of instances that are not
   alone in another component's instance. 2 of the 64 tuning components below 0.5 match a label.
4. **Semantic counts the name only as far as it is the component's own:** half for a collision
   told apart by evidence, nothing for one told apart only by a number. Collision losers match a
   label 15% of the time (6% for ordinals), others 44%.
5. **Weights:** cohesion 0.35 → 0.10 (0.95–1 on nearly every component), standalone 0.25. The
   bands stay at 0.80 and 0.60; task 12's recalibration moved weights and bands without new
   evidence and did not hold on held-out pages.
6. **`minConfidence` 0.6:** Low components are left out (1 of the 121 Low components of the 24
   pages matched a labelled one).

Reliability, band → components (share matched to a labelled component), before → after:

| set                | High                  | Medium                | Low                        |
| ------------------ | --------------------- | --------------------- | -------------------------- |
| tuning (14)        | 250 (44%) → 175 (61%) | 211 (14%) → 181 (18%) | 5 (0%) → 82 (1%), left out |
| held-out (6)       | 95 (49%) → 64 (66%)   | 76 (22%) → 75 (29%)   | 2 (0%) → 21 (0%), left out |
| fresh held-out (4) | 77 (48%) → 50 (64%)   | 53 (26%) → 57 (33%)   | 3 (0%) → 18 (0%), left out |

The High band keeps 106 of the 110 matched High components on the tuning pages (42 of 47 and 32
of 37 on the held-out sets): it got smaller by losing unmatched components. It still falls short
of 80% matched: what remains is mostly controls inside cards and table rows the labels leave out
(see the label review guide), single-instance regions the drafts do not label, and splits.

| macro, 0.5.0 → 0.6.0 | P             | R             | F1            | ARI           | High      | High matched | High names / all | High names / matched | names µ / M        |
| -------------------- | ------------- | ------------- | ------------- | ------------- | --------- | ------------ | ---------------- | -------------------- | ------------------ |
| all 24               | 0.723 → 0.755 | 0.775 → 0.752 | 0.727 → 0.736 | 0.537 → 0.544 | 422 → 289 | 46% → 62%    | 27% → 40%        | 58% → 64%            | 50 / 49 → 51 / 50% |
| baseline 20          | 0.743 → 0.774 | 0.780 → 0.760 | 0.743 → 0.754 | 0.581 → 0.591 | –         | –            | –                | –                    | –                  |
| tuning (14)          | 0.768 → 0.796 | 0.765 → 0.745 | 0.754 → 0.761 | 0.593 → 0.605 | 250 → 175 | 44% → 61%    | 27% → 39%        | 62% → 65%            | 53 / 52 → 53 / 53% |
| held-out (6)         | 0.684 → 0.723 | 0.817 → 0.795 | 0.717 → 0.738 | 0.553 → 0.556 | 95 → 64   | 49% → 66%    | 27% → 41%        | 55% → 62%            | 44 / 43 → 44 / 43% |
| fresh held-out (4)   | 0.623 → 0.660 | 0.747 → 0.715 | 0.647 → 0.645 | 0.314 → 0.311 | 77 → 50   | 48% → 64%    | 25% → 40%        | 51% → 63%            | 51 / 50 → 53 / 51% |

Tuning P / R / F1 by cut: 0 → 0.766 / 0.762 / 0.752; 0.6 → 0.796 / 0.745 / 0.761; 0.65 → 0.811 /
0.734 / 0.763; 0.7 → 0.822 / 0.708 / 0.751. Precision reaches 0.80 from 0.65, but that cut fails
the regression rule on docs-python (−0.051) and was never a candidate default. On the held-out set
0.7 gives 0.756 / 0.757 / 0.744, on the fresh set 0.693 / 0.690 / 0.642.

Pages moving most against the baseline: news-techcrunch +0.089, saas-linear +0.085, news-npr
+0.033 (noise left out); docs-python −0.047, whose code blocks, version notes and admonitions the
engine splits into look-alikes named only by an ordinal (`Highlight3`, `Admonition4`): they now
score Low and are left out, losing the recall they held without matching anything. That is a
grouping problem for a later task. On the fresh pages dash-tabler −0.020 (not in the baseline).
Without the cut, grouping is as under 0.5.0 except that `main` and nested landmarks are no longer
predicted, which costs about 0.003 F1 on every page: B-cubed counts each predicted singleton as a
perfectly scored item.

### Engine 0.5 results (draft labels)

Task 15 added names from the page's words (rule 3 above) and four fresh held-out pages labelled
before the change (`docs/labelling.md`, looked at three times). Grouping is unchanged: every page's
P, R and F1 are as under 0.4.0. Names, before → after:

| set                | names µ   | names M   | High: names / all | High: names / matched |
| ------------------ | --------- | --------- | ----------------- | --------------------- |
| all 20 baseline    | 46% → 50% | 44% → 49% | 25% → 27%         | 54% → 60%             |
| tuning (14)        | 47% → 53% | 45% → 52% | 24% → 27%         | 55% → 62%             |
| held-out (6)       | 42% → 44% | 41% → 43% | 26% → 27%         | 53% → 55%             |
| fresh held-out (4) | 49% → 51% | 48% → 50% | 23% → 25%         | 49% → 51%             |

No page lost a name. The gains are smaller off the tuning pages, and names over all High
components barely move, because only ≈46% of High components match a labelled one: an unmatched
component cannot be named as labelled. `textNameConsensus` from 0.6 to 1 gives the same tuning
scores; it stays at 0.8. Engine time is unchanged (194 ms against 196 ms over the 24 pages).

### Engine 0.4 results (draft labels)

Task 12 tuned precision and naming on the 14 tuning pages, with general rules only, and checked
the held-out pages three times (logged in the task's notes). The precision losses were
typography and slots reported as components, and look-alikes split by an optional part:

| change (tuning macro)                                                      |     P |     R |    F1 |
| -------------------------------------------------------------------------- | ----: | ----: | ----: |
| engine 0.3.0                                                               | 0.595 | 0.833 | 0.667 |
| inline prose, text blocks, table slots, control faces are not candidates   | 0.674 | 0.790 | 0.707 |
| painted means a background, shadow or full border; decorations; text links | 0.701 | 0.779 | 0.724 |
| optional parts make declared variants                                      | 0.715 | 0.787 | 0.735 |
| definition terms; text links through collapsed spans                       | 0.727 | 0.780 | 0.739 |
| lone images and graphics                                                   | 0.732 | 0.778 | 0.742 |
| a list item takes a painted box filling it as its face                     | 0.766 | 0.766 | 0.753 |
| so does an interactive host, unless the box is a control                   | 0.768 | 0.765 | 0.754 |

| macro               | P     | R     | F1    | ARI   | names µ | High: matched | High: names / matched |
| ------------------- | ----- | ----- | ----- | ----- | ------- | ------------- | --------------------- |
| all pages, 0.3.0    | 0.592 | 0.838 | 0.667 | 0.467 | 38%     | 39%           | 44%                   |
| all pages, 0.4.0    | 0.743 | 0.780 | 0.743 | 0.581 | 45%     | –             | –                     |
| tuning (14), 0.3.0  | 0.595 | 0.833 | 0.667 | 0.468 | 36%     | 36%           | 42%                   |
| tuning (14), 0.4.0  | 0.768 | 0.765 | 0.754 | 0.593 | 47%     | 44%           | 55%                   |
| held-out (6), 0.3.0 | 0.585 | 0.851 | 0.666 | 0.466 | 42%     | 48%           | 49%                   |
| held-out (6), 0.4.0 | 0.684 | 0.817 | 0.717 | 0.553 | 41%     | ≈49%          | ≈51%                  |

Precision rose on both sets; recall fell less, partly because B-cubed counts an unlabelled
prediction as perfectly recalled, so removing noise costs recall mechanically. The naming rules
(namespaces, logos, footer links, rule-order collisions, evidence qualifiers) raised matched names
by 10 points on the tuning pages and 2 on the held-out ones. A recalibration of the confidence
weights and bands helped the tuning pages only and was reverted. Threshold sweeps
(`mergeThreshold` 0.8–0.9, `styleWeight` 0.2–0.45, `classWeight` 0.15–0.3, `edgeThreshold` 0.75,
`partContainment` 0.7 and 0.9, `minComponentInstances` 3) moved tuning F1 by at most 0.007, so the
defaults stay. Dropping components below a confidence cut trades recall for precision; on the
tuning pages a cut of 0.78 gives P 0.821, R 0.711, F1 0.753, but it is not a default until reviewed
labels confirm it. The held-out High figures (≈) were rescored from the confidence inputs at the
last held-out check, before the bands were reverted, and may differ by a component or two from
`pnpm atlas eval`, which bands rounded scores. `docs/label-review-guide.md` lists the label errors
tuning turned up.

### Engine v2 results (draft labels)

Task 7 recovered the recall task 6 traded away. `pnpm atlas eval`'s split output and a
per-label trace showed three causes, each fixed by a general rule rather than a page-specific
one:

- **Atomic units folded as parts.** Hacker News's vote arrow (`a(div)`, a sprite in an
  unboxed link) and the books star rating (`p(i+)`) were not controls, so they folded into the
  story row and the card. Icon controls, badges and ratings are now atomic, as the plan's
  "buttons, inputs, badges stay top-level" asks.
- **The wrong one of two nested boxes.** The books `article` folded into its unstyled grid
  `li`. A declared unit (`article`, `figure`, a custom element) in a generic host is now framed,
  and the frame is dropped. An unnamed `<form>` around a lone button was a landmark, and so
  could never be dropped; ARIA says it is not.
- **Colour variants never merged.** AdminLTE's card tool buttons, badges, stat boxes and
  calendar days split by colour. Declared variants now merge.

Only the tuning pages informed decisions, with a sweep around the new defaults (tuning macro
F1): `declaredVariantSimilarity` 0 → 0.664, 0.85 → 0.671, 0.9 → 0.672, 0.95 → 0.672;
`mergeThreshold` 0.8 → 0.666, 0.85 → 0.672, 0.9 → 0.671; `partContainment` 0.7 → 0.679, 0.8 →
0.672, 0.9 → 0.665; `edgeThreshold` 0.6–0.7 → 0.672. Precision and recall did not conflict:
both rose. `partContainment` stays at 0.8 ("nearly always"); 0.007 is noise on seven draft
pages. The baseline in `fixtures/eval-baseline.json` now holds the v2 scores.

| macro            |     P |     R |    F1 |   ARI | names µ |
| ---------------- | ----: | ----: | ----: | ----: | ------: |
| all pages, v1    | 0.606 | 0.825 | 0.656 | 0.533 |     n/a |
| all pages, v2    | 0.643 | 0.884 | 0.709 | 0.615 |     49% |
| tuning (7), v1   | 0.583 | 0.804 | 0.615 | 0.485 |     n/a |
| tuning (7), v2   | 0.614 | 0.895 | 0.682 | 0.588 |     48% |
| held-out (3), v1 | 0.662 | 0.876 | 0.752 | 0.645 |     n/a |
| held-out (3), v2 | 0.710 | 0.859 | 0.773 | 0.676 |     52% |

Most wrong names are reasonable but not the labeller's (`Athing` for Hacker News's story row,
`IconButton` for its vote button) or ordinals among look-alike cards (`Card2`); landmark,
control and card names are mostly right.

### Engine v1 results (draft labels)

Tuned on the 7 tuning pages only, with a small sweep of `mergeThreshold`, `edgeThreshold`,
`partContainment` and the weights; the held-out pages were scored once, at the end. The
baseline in `fixtures/eval-baseline.json` now holds the v1 scores.

| macro            |     P |     R |    F1 |   ARI |
| ---------------- | ----: | ----: | ----: | ----: |
| all pages, v0    | 0.480 | 0.904 | 0.609 | 0.478 |
| all pages, v1    | 0.606 | 0.825 | 0.656 | 0.533 |
| tuning (7), v0   | 0.434 | 0.910 | 0.567 | 0.431 |
| tuning (7), v1   | 0.583 | 0.804 | 0.615 | 0.485 |
| held-out (3), v0 | 0.586 | 0.889 | 0.706 | 0.589 |
| held-out (3), v1 | 0.662 | 0.876 | 0.752 | 0.645 |

Most of the gain is the parts rule; on these labels merging itself is roughly neutral
(`mergeThreshold: 1` scores 0.621 on the tuning pages, 0.85 scores 0.615), because merges also pull
unlabelled singleton atoms into components. Recall falls where the labels name a part as a
component (Hacker News vote buttons, the books star rating) or label the inner of two nested
boxes (the books `article` inside its unstyled `li` grid cell).

## Fixture corpus

`fixtures/pages/<slug>/` holds frozen captures that tasks 3 and 4 run on offline:
`snapshot.json.gz`, a full-page `screenshot.jpg` (JPEG quality 70, cut at 10,000 px) and
`meta.json` (URL, capture time, browser, viewport, counts). `fixtures/corpus.txt` lists every page
with its category, stack and last capture date.

```bash
pnpm capture https://example.com/ --slug example --viewport 1440x900 --deep
```

```bash
pnpm capture --list fixtures/corpus.txt --only docs-vue,news-hn
```

`--list` captures every listed page (or `--only` some of them), keeps going past failures and
writes today's date into the `captured` column of each page it captured. Captures run in
Playwright's Chromium with a pinned locale, time zone, colour scheme and reduced motion.

**Archives for offline replay.** The browser suites and the benchmark load the corpus pages
themselves, not just their snapshots, so each page is also recorded once into a network archive:

```bash
pnpm capture --list fixtures/corpus.txt --archive
```

writes `fixtures/archives/<slug>.har.zip` (every response the page loaded while it settled and
was scrolled to the bottom and back) and `<slug>.json` (URL, time, browser, size, SHA-256). Tests
replay it with Playwright's `routeFromHAR` under the page's real URL, so the `activeTab` grant
behaves as on the live site; any request the archive lacks is aborted, so nothing reaches the
network. Archives are not committed: the 20 take 84 MB of third-party scripts, styles and images.
Benchmark results record each archive's SHA-256 and compare only runs on the same recording.

> **Third-party content.** The corpus contains captures (DOM text samples and screenshots) of
> public third-party sites. That is fine while this repository is private. **If it is ever made
> public, delete `fixtures/pages/` from the repository and its history first.**

## Tooling notes

- Dependency versions are pinned exactly.
- esbuild's install script is declined (`allowBuilds` in `pnpm-workspace.yaml`): it only
  verifies the platform binary, which pnpm installs anyway.
- TypeScript is pinned to **6.0.3**, not 7.x. typescript-eslint supports only TypeScript
  `<6.1`, and the TypeScript 7 (native) package doesn't ship the compiler API it needs.
