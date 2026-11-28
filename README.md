# Component Atlas

Component Atlas is a local-first developer tool. It scans a web page and finds reusable UI
components (cards, buttons, navs, forms) by grouping repeated DOM structures. It ships as a Chrome
Manifest V3 extension with its UI in the side panel. It has no backend, and it sends no page data
anywhere.

> **Status:** task 4 of 5. The extension extracts a versioned snapshot of the page (structure,
> text kinds, quantised styles) and shows its statistics; a Playwright CLI captures the same
> snapshots into a frozen fixture corpus. The engine turns a snapshot into exact component atoms,
> reported by `pnpm atlas` over the corpus. `pnpm label` edits ground-truth labels, and
> `pnpm atlas eval` scores the engine against them with a regression rule. The panel's component
> list comes in task 5.

## Architecture

```
 toolbar click ──▶ background (service worker, stateless)
                    └─ action.onClicked → sidePanel.open()   ← also grants activeTab

 side panel (React)                               page (content script, injected on demand)
 ├─ injectScanner()  ── scripting.executeScript ─▶ scan.content.ts
 └─ scanTab() ── chrome.tabs.connect port ──────▶ handleOperation(scanOperation, createScanHandler)
      callOperation(scanOperation)  ◀── scan.progress / scan.done / scan.error ──┘
      SnapshotAssembler ◀── progress: { phase } … { chunk, seq, 2,000 nodes } … done: { meta }
```

- **A scan** runs `extractSnapshot()` from `packages/extractor` in the page, then streams the
  snapshot's nodes to the panel as `chunk` progress messages and finishes with its metadata. The
  panel reassembles and checks the snapshot (chunk order, node count) and shows its statistics.

- **Operations** are the unit of messaging. `defineOperation()` in `packages/schema` declares one
  request → progress\* → result | error exchange, and produces the Zod schemas for both directions.
  The error codes are typed: every operation has `cancelled` and `internal`, and adds its own.
- **The messaging layer** (`packages/messaging`) runs operations over any `Transport`.
  `callOperation` is the caller side: progress callback, `AbortSignal` cancellation, typed
  `OperationError`. `handleOperation` is the handler side: abort on cancel or disconnect, and
  unexpected throws mapped to `internal`. Both validate every message they send and receive.
  Malformed messages go to a protocol-error reporter; they're never silently dropped.
- **Transports** adapt real channels. Today: `chromePortTransport` (extension) and
  `createMemoryTransportPair` (tests). The later Worker RPC and highlight commands need one more
  adapter and a new `defineOperation`, not a new protocol.
- **Permissions** are only `activeTab`, `scripting`, `storage` and `sidePanel`: no host
  permissions, and no content script in the manifest. The toolbar click grants `activeTab` for
  the current tab, and the grant is lost when the tab navigates to another origin. Browser pages,
  the Chrome Web Store and other extensions' pages can never be scanned. Why the panel isn't opened
  with `openPanelOnActionClick`: see the [`activeTab` spike](docs/spikes/active-tab.md).

## Packages

| Path                 | Role                                                                                                                                                | May use the DOM?                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `packages/schema`    | Shared types and Zod schemas: `defineOperation`, `scanOperation`, the snapshot format (`NodeRecord`), the engine's `PageAnalysis`, ARIA role tables | no                              |
| `packages/messaging` | Runs operations over a `Transport`: `callOperation`, `handleOperation`, `OperationError`                                                            | no (worker-safe)                |
| `packages/extractor` | DOM → `Snapshot`: stabilise, pass 1 (structure), pass 2 (styles). Content script and Playwright                                                     | yes                             |
| `packages/engine`    | `Snapshot` → `PageAnalysis`: wrapper collapsing, class normalisation, candidates, fingerprints, exact atoms. Runs in a Worker and in Node           | **never** (no Node APIs either) |
| `apps/extension`     | WXT + React MV3 extension: `src/entrypoints`, `src/panel`, `src/content`, `src/messaging` (adapters)                                                | yes                             |
| `tools/capture`      | `pnpm capture`: Playwright CLI that injects the extractor bundle and writes `fixtures/pages/<slug>`                                                 | —                               |
| `tools/atlas`        | `pnpm atlas`: engine reports and `eval` over fixtures; owns the fixture layout (snapshots, labels, eval corpus, baseline)                           | —                               |
| `tools/eval`         | Pure detection metrics (B-cubed, ARI, cluster matching, split/merge errors, name rate), the baseline and the regression rule                        | no (no Node APIs either)        |
| `tools/label`        | `pnpm label`: local labelling tool (Node server + Vite/React app) that reads snapshots and writes `labels.json`                                     | the app only                    |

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
  changes atoms or ids.
- **Golden reports** (`tools/atlas/src/golden.test.ts`) run the engine on four corpus pages and
  compare the full atom report with `tools/atlas/golden/<slug>.txt`. A change to groupings shows
  up as a reviewable diff; after an intended one, run `pnpm test:unit -u` and review the diff.
- **Eval tests.** Metric specifications on hand-computed examples (perfect, all-merged,
  all-split, a mixed B-cubed and ARI case, noise and missed nodes), matching, split and merge
  errors, the baseline rule, and the labels schema. `tools/atlas/src/eval-run.test.ts` runs the
  harness on the real labelled corpus: the current engine passes the committed baseline, and a
  deliberately broken engine (`shapeHashDepth: 0`) fails the regression rule.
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
4. Click **Scan page**. The panel shows the snapshot's elements, styled nodes, size in KB and
   per-phase timings.

## Detection engine (v0)

`analyzeSnapshot(snapshot, { settings })` in `packages/engine` is pure and deterministic: the
same snapshot and settings give the same `PageAnalysis` (`packages/schema/src/analysis.ts`),
timings aside. Thresholds live in `packages/engine/src/config.ts` (`EngineSettings` is what the
eval harness sweeps); the stages are exported for it too. In order (plan §6.2–6.6):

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
   normalised classes (CSS Modules, BEM, styled-components, scopes, utilities, hashes).
4. **Exact atoms.** Group by shape hash and style signature; keep two or more instances, or a
   landmark. Ids derive from the key; atoms sort by instance count, then key.

```bash
pnpm atlas report fixtures/pages/shop-allbirds --top 20
```

```bash
pnpm atlas report --all
```

```bash
pnpm atlas classes --all
```

`report --all` prints one line per page with the median engine time of five runs. `classes`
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

`eval` runs the engine on each labelled page and compares its kept atoms with the labels over the
union of labelled and predicted nodes; a node missing on one side is a singleton there. It prints:

- **Per page:** B-cubed precision, recall and F1 over instances, the Adjusted Rand Index,
  components matched one to one (greedy, Jaccard ≥ 0.5), the accepted-name rate (`n/a` until the
  engine names components) and the change against the baseline.
- **Worst errors per page:** splits (a component spread over atoms or not predicted), merges (an
  atom mixing components) and noise (an atom nobody labelled).
- **Averages:** micro (all items pooled) and macro (mean of pages), for all pages, reviewed and
  draft labels, and the tuning and held-out sets.

The regression rule compares with `fixtures/eval-baseline.json`. It exits 1 when the macro F1 over
the pages it can compare drops by more than 0.02, or any page's F1 drops by more than 0.05
(thresholds in `tools/eval/src/config.ts`). Pages whose labels changed since the baseline are
reported, not judged. `--update-baseline` records the run's scores after an intended change. The
command is CI-ready but runs locally.

Metrics are pure (`tools/eval`). A new predictor (approximate clustering, named components)
plugs in as another `Predictor`: `Snapshot → { clusters, nodeOf }`.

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
