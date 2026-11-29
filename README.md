# Component Atlas

Component Atlas is a local-first developer tool. It scans a web page and finds reusable UI
components (cards, buttons, navs, forms) by grouping repeated DOM structures. It ships as a Chrome
Manifest V3 extension with its UI in the side panel. It has no backend, and it sends no page data
anywhere.

> **Status:** task 6, engine v1. A scan in the side panel extracts a versioned snapshot of the
> page, runs the engine on it in a Web Worker and lists the page's components: clusters of
> near-duplicate atoms, with their parts folded in and a confidence score. Hovering, pinning or
> X-raying a component outlines all of its instances on the page through an overlay. A
> Playwright CLI captures the same snapshots into a frozen fixture corpus, `pnpm atlas` reports
> the engine over it, `pnpm label` edits ground-truth labels and `pnpm atlas eval` scores the
> engine against them with a regression rule. Naming, variants, thumbnails, persistence,
> overrides and export come next.

## Architecture

```
 toolbar click ──▶ background (service worker, stateless)
                    └─ action.onClicked → sidePanel.open()   ← also grants activeTab

 side panel (React)                                 page (content script, injected on demand)
 ├─ PageConnection.open() ── executeScript ───────▶ page.content.ts → PageSession
 │    one chrome.tabs.connect port, kept open ────▶   scan            → extractPage + RegistryBuilder
 │    scanTab(): SnapshotAssembler ◀── chunks ────┘   highlight(.clear), scrollTo, measure → Overlay
 │    PageClient (scanId) ── highlight… ──────────▶   page.changed (subscription)  ElementRegistry
 └─ EngineClient ── workerTransport ──▶ engine.worker.ts: serveEngine → analyzeSnapshot
```

- **A scan** runs `extractPage()` from `packages/extractor` in the page, then streams the
  snapshot's nodes to the panel as `chunk` progress messages and finishes with a `scanId` and the
  metadata. While it streams, the page script indexes the same nodes into an element registry.
  The panel reassembles and checks the snapshot (chunk order, node count), sends it to the engine
  in a Web Worker (`analyze`), and lists the result. The worker runs on the extension's origin,
  because page CSP can forbid workers in content scripts.
- **After the scan** the same port carries the page operations (`packages/schema/src/page.ts`):
  `highlight` (a layer, coloured groups of node ids), `highlight.clear`, `scrollTo`, `measure`
  (its result is the plan's `rects`) and `page.changed`, a subscription that reports how much of
  the scanned DOM has changed. Each names its scan, so the page answers `stale_scan` instead of
  outlining the wrong elements after a rescan or reload.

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
- **Permissions** are only `activeTab`, `scripting`, `storage` and `sidePanel`: no host
  permissions, and no content script in the manifest. The toolbar click grants `activeTab` for
  the current tab, and the grant is lost when the tab navigates to another origin. Browser pages,
  the Chrome Web Store and other extensions' pages can never be scanned. Why the panel isn't opened
  with `openPanelOnActionClick`: see the [`activeTab` spike](docs/spikes/active-tab.md).

## Packages

| Path                 | Role                                                                                                                                                  | May use the DOM?                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `packages/schema`    | Shared types and Zod schemas: `defineOperation`, `scanOperation`, the snapshot format (`NodeRecord`), the engine's `PageAnalysis`, ARIA role tables   | no                              |
| `packages/messaging` | Runs operations over a `Transport`: `callOperation`, `handleOperation`, `OperationError`                                                              | no (worker-safe)                |
| `packages/extractor` | DOM → `Snapshot`: stabilise, pass 1 (structure), pass 2 (styles). Content script and Playwright                                                       | yes                             |
| `packages/engine`    | `Snapshot` → `PageAnalysis`: wrapper collapsing, class normalisation, candidates, fingerprints, atoms, clustering, parts, confidence. Worker and Node | **never** (no Node APIs either) |
| `apps/extension`     | WXT + React MV3 extension: `src/entrypoints`, `src/panel` (inventory UI), `src/content` (registry, overlay), `src/engine` (worker), `src/messaging`   | yes                             |
| `tools/capture`      | `pnpm capture`: Playwright CLI that injects the extractor bundle and writes `fixtures/pages/<slug>`                                                   | —                               |
| `tools/atlas`        | `pnpm atlas`: engine reports and `eval` over fixtures; owns the fixture layout (snapshots, labels, eval corpus, baseline)                             | —                               |
| `tools/eval`         | Pure detection metrics (B-cubed, ARI, cluster matching, split/merge errors, name rate), the baseline and the regression rule                          | no (no Node APIs either)        |
| `tools/label`        | `pnpm label`: local labelling tool (Node server + Vite/React app) that reads snapshots and writes `labels.json`                                       | the app only                    |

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
  implicit ARIA), raw `classes`, five kept `attrs` (`type`, `href`, `aria-label`, `data-testid`,
  `name`), a `rect` in whole document px, a `text` summary (`kind`, `len`, a sample of at most 40
  characters), a `leaf` kind, style-scope ids (`data-v-*`, `_ngcontent-*`, `_nghost-*`, `svelte-*`,
  `sc-*`), and optionally a quantised `style` vector, `hidden` (closed dialog, menu or popover),
  `shadowHost` and `repeatsOmitted`.
- **`meta`** carries `snapshotVersion`, `extractorVersion`, URL, viewport, pixel ratio, document
  size, counts (nodes, visited, styled, omitted, shadow roots), `truncated`, `settled` and
  wall-clock durations per phase.

Captures are deterministic: two extractions of an unchanged page give byte-identical `nodes`.
Any change that alters snapshots bumps `EXTRACTOR_VERSION` (`packages/extractor/src/config.ts`);
a change to the format itself bumps `SNAPSHOT_VERSION`, and the corpus is re-captured.

### Extraction rules (v0)

All thresholds live in `packages/extractor/src/config.ts`. In order:

1. **Stabilise.** Wait for `readyState === 'complete'`, 500 ms without a new resource and 300 ms
   without a DOM mutation, giving up after 5 s (`meta.settled = false`). A deep scan then scrolls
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

| Command                                        | What it does                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm build`                                   | Builds the extension into `apps/extension/.output/chrome-mv3`               |
| `pnpm typecheck`                               | `tsc` for every package                                                     |
| `pnpm lint`                                    | ESLint (typescript-eslint `strictTypeChecked`) + Prettier check             |
| `pnpm format`                                  | Prettier write                                                              |
| `pnpm test`                                    | Vitest unit tests, then the Playwright smoke tests (run `pnpm build` first) |
| `pnpm --filter @component-atlas/extension dev` | WXT dev mode with live reload                                               |
| `pnpm capture …`                               | Captures fixture pages; see [Fixture corpus](#fixture-corpus)               |
| `pnpm atlas …`                                 | Engine reports over fixtures; see [Detection](#detection-engine-v0)         |
| `pnpm atlas eval`                              | Detection metrics against labels; see [Evaluation](#evaluation)             |
| `pnpm label`                                   | Labelling tool at http://127.0.0.1:5178/; see [Evaluation](#evaluation)     |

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
  an instance of its component, and a merge threshold of 1 reproduces the exact atoms.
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
  re-measuring 520 outlines on resize takes under 16 ms.
- **Live check (opt-in)**, `e2e/live.spec.ts`: scans five corpus sites and checks every outline
  of their largest components against the page script's own measurements, after scroll and
  resize, and prints the scan timings. It needs the network, so it is not part of `pnpm test`:

  ```bash
  ATLAS_LIVE=1 pnpm --filter @component-atlas/extension exec playwright test live
  ```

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

### Load the extension by hand

1. Run `pnpm build`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose
   `apps/extension/.output/chrome-mv3`.
3. Open a normal web page and click the Component Atlas toolbar icon. The side panel opens.
4. Click **Scan page**. The panel lists the page's components; see
   [Inventory and overlay](#inventory-and-overlay).

## Inventory and overlay

The panel lists the top-level components, most instances first, in a virtualised list. Each row
shows the component's colour, its medoid's structure descriptor as a provisional name, the root
role or tag, a landmark badge, the number of member atoms and the instance count. Every
highlight covers all of a component's instances, whichever atom each belongs to. The summary line
above the list gives the counts and the scan's timings (extract in the page + transfer + analyse
in the worker); it unfolds to the snapshot's statistics.

| Input                               | Effect                                                          |
| ----------------------------------- | --------------------------------------------------------------- |
| hover a row                         | transient dashed outline on every instance                      |
| click a row, or `h`                 | pins the highlight: solid outlines with numbered badges         |
| `›` on a row, double-click, `Enter` | detail view (pins the component): see below                     |
| click an instance                   | scrolls the page to it and pulses its outline                   |
| **X-ray**, or `x`                   | outlines every listed component at once, each in its own colour |
| `/`                                 | search descriptor, tag, role, class tokens and scope ids        |
| `j` / `k`                           | move the cursor                                                 |
| `Esc`                               | close the detail view and clear the hover and pinned highlights |

The detail view shows the root, the confidence band (its inputs on hover), the medoid's coarse
style, the parts (instances, the share of the component's instances that contain each, and any
outside them), the member atoms (the medoid first) and the instances with their positions.
Naming, variants, thumbnails, persistence and export are later tasks.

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

## Detection engine (v1)

`analyzeSnapshot(snapshot, { settings })` in `packages/engine` is pure and deterministic: the
same snapshot and settings give the same `PageAnalysis` (`packages/schema/src/analysis.ts`),
timings aside. Thresholds live in `packages/engine/src/config.ts` (`EngineSettings` is what the
eval harness sweeps); the stages are exported for it too. In order (plan §6.2–6.8):

1. **Index and collapse wrappers.** The node list is checked (ids, pre-order) and indexed. A node
   with one element child, the same rect within 1 px, no box styling, no role, no text and a
   non-custom tag collapses into its child.
2. **Select candidates.** Visible, at least 64 px², at most 400 elements (unless a landmark), not
   plain text, and meaningful: box styling, interactive (links only when laid out as a box),
   semantic, two or more children, or a custom element. Rejections are counted by reason.
3. **Fingerprint.** Token `tag|role|layout|leaf`; a 64-bit Merkle shape hash at depth 3 with
   runs of equal siblings folded once (`li+`); path shingles to depth 4; a readable coarse style
   signature (`bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`, colours parsed from
   `rgb`/`lab`/`oklab`/`oklch`); a structure descriptor (`article(img, div(h3, span[price]), button)`);
   normalised classes (CSS Modules, BEM, styled-components, scopes, utilities, hashes); the parent's
   label; and whether the candidate is an atomic control (a button, input, tab, or a link drawn as
   a visible box).
4. **Exact atoms.** Group by shape hash and style signature, singletons included. Ids derive from
   the key; atoms sort by instance count, then key.
5. **Cluster** (`src/similarity`, `src/clustering`, `src/components/cluster-atoms.ts`). Each atom
   is profiled by its most common shingle set and the class tokens all its members share.
   - **Similarity** is the weighted mean of three signals (weights `structureWeight` 0.45,
     `styleWeight` 0.30, `classWeight` 0.15; a signal one side lacks is left out and the rest
     re-normalise). Structure is Jaccard over the shingles below the root, which matching roots
     share by construction, with a prior of 1 added to the union so that one shared path of one
     scores 0.5, not 1. Style compares the signatures field by field: colours by CIE76 ΔE (1 up to
     2, 0 from 25), radius and font size by bucket distance, the rest by equality. Roots of a
     different tag or role score 0, and two distinct atoms never score a full 1.
   - **Blocking.** MinHash over the full shingle sets (64 seeded permutations) and LSH with 16
     bands of 4 rows propose the pairs to score; nothing compares all pairs.
   - **Linkage.** Pairs scoring at least `edgeThreshold` (0.65) become edges; instance-weighted
     average linkage, with missing edges as 0, merges while the average is at least
     `mergeThreshold` (0.85). Each cluster is a component; its medoid (the member most similar
     to the rest) gives it its id, descriptor and style. At 1 the components are the exact atoms.
6. **Keep and fold parts** (`src/components/parts.ts`). Clusters with two or more instances, or a
   landmark, are kept. A kept cluster X folds into Y as a part when at least `partContainment`
   (0.8) of X's instances sit inside Y's instances and at least that share of them are the only X
   in their Y. Parts of parts fold into the top-level ancestor. What stays top-level, and is
   tested as the boundary: landmarks; X that also appears outside Y (standalone reuse); several
   X per Y (list items); X that is all Y holds while X is drawn as a box and Y is not (a button
   alone in a form: Y is only a frame); and atomic controls, unless the control is all Y holds
   (the link filling a nav `li`, which is one unit with it). Each part records its coverage (the
   share of Y's instances that contain it) and how many of its instances fell outside.
7. **Confidence** (`src/components/confidence.ts`), plan §6.8: 0.35 cohesion (instance-weighted
   similarity of the member atoms to the medoid) + 0.20 support (min(1, log₂(n + 1) / 3)) + 0.20
   separation (1 − the medoid's highest similarity to a blocking neighbour's medoid) + 0.10
   consistency (the larger share of instances under the most common parent label or style scope).
   The plan's 0.15 `semantic` term needs naming rules, so it is left out and the weights
   re-normalise; the source-evidence override waits for Phase 3. Bands: high ≥ 0.80, medium ≥
   0.60, low below.

`PageAnalysis` (engine `0.2.0`) lists the top-level `components` (member atom ids, instances,
parts, confidence) and the member `atoms`, each pointing at its component. Counts give atoms,
clusters, components and parts.

```bash
pnpm atlas report fixtures/pages/shop-allbirds --top 20
```

```bash
pnpm atlas report --all
```

```bash
pnpm atlas classes --all
```

`report` prints each component with its confidence, its member atoms and its parts. `report --all`
prints one line per page with the median engine time of five runs. `classes`
shows how every class name in the corpus is normalised: the tuning loop for the hash detector.

## Evaluation

Ground truth is in `fixtures/pages/<slug>/labels.json` (schema: `packages/schema/src/labels.ts`):
named components, each a list of snapshot node indices, plus `status` (`draft` or `reviewed`),
`reviewedBy`, and the sha256 of the snapshot the labels were made on. Nodes no component lists are
"not a component". [`docs/labelling.md`](docs/labelling.md) has the labelling rules and the review
workflow. `fixtures/eval-corpus.json` lists the evaluated pages (two each of shop, SaaS, docs, news
and dashboard) and marks 3 of them held out from tuning.

```bash
pnpm label
```

`pnpm label` serves the labelling tool on 127.0.0.1 only (`--port`, `--pages`). It draws the
screenshot with the candidate boxes from snapshot rects, including the boxes below the
screenshot's 10,000 px cut. Click or `⇧`-drag boxes to assign them to a component, then name,
categorise and save. The Inspector shows each box's node index and structure descriptor, and `?`
lists the shortcuts. The engine's atoms are an overlay (`A`) that is off by default.

```bash
pnpm atlas eval [--page <slug>] [--update-baseline]
```

`eval` runs the engine on each labelled page and compares its top-level components with the labels
(parts are not predicted components, as the labelling guide says) over the
union of labelled and predicted nodes; a node missing on one side is a singleton there. It prints:

- **Per page:** B-cubed precision, recall and F1 over instances, the Adjusted Rand Index,
  components matched one to one (greedy, Jaccard ≥ 0.5), the accepted-name rate (`n/a` until the
  engine names components) and the change against the baseline.
- **Worst errors per page:** splits (a labelled component spread over predicted ones or not
  predicted), merges (a predicted component mixing labelled ones) and noise (a predicted
  component nobody labelled).
- **Averages:** micro (all items pooled) and macro (mean of pages), for all pages, reviewed and
  draft labels, and the tuning and held-out sets.

The regression rule compares with `fixtures/eval-baseline.json`. It exits 1 when the macro F1 over
the pages it can compare drops by more than 0.02, or any page's F1 drops by more than 0.05
(thresholds in `tools/eval/src/config.ts`). Pages whose labels changed since the baseline are
reported, not judged. `--update-baseline` records the run's scores after an intended change. The
command is CI-ready but runs locally.

Metrics are pure (`tools/eval`). A new predictor (named components, variants) plugs in as
another `Predictor`: `Snapshot → { clusters, nodeOf }`.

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

> **Third-party content.** The corpus contains captures (DOM text samples and screenshots) of
> public third-party sites. That is fine while this repository is private. **If it is ever made
> public, delete `fixtures/pages/` from the repository and its history first.**

## Tooling notes

- Dependency versions are pinned exactly.
- esbuild's install script is declined (`allowBuilds` in `pnpm-workspace.yaml`): it only
  verifies the platform binary, which pnpm installs anyway.
- TypeScript is pinned to **6.0.3**, not 7.x. typescript-eslint supports only TypeScript
  `<6.1`, and the TypeScript 7 (native) package doesn't ship the compiler API it needs.
