# Release 0.1.0: release candidate checks (task 24)

The 0.1.0 release candidate is `main` at engine 0.10.0, extension version 0.1.0. This page records
what was checked before handing it to Gate 1 testers and the Chrome Web Store, what was found and
what was fixed. What 0.1.0 does for its users is in [`CHANGELOG.md`](../CHANGELOG.md); the
measured §10 items are in [`mvp-checklist.md`](mvp-checklist.md).

## §10 items 5–12, re-verified on engine 0.10.0

All on the reference laptop (Apple M4, Chrome for Testing 159), 2026-12-13, corpus pages replayed
from their archives.

| #   | Item               | Result                                                                                                                                      |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 5   | 5k elements < 2 s  | 667 ms median (p95 675); corpus pages up to 5,000 elements 380–584 ms                                                                       |
| 6   | 20k elements < 6 s | 1,166 ms median (p95 1,268; a second run of 10: 1,139); the corpus pages over 5,000 elements 449–2,776 ms                                   |
| 7   | no task > 50 ms    | none in 130 scans (26 pages × 5) and 10 more 20k scans; one panel task of exactly 50 ms in one 20k run, so the budget is met with no margin |
| 8   | zero page errors   | 0 on all 24 pages (`pnpm test:page-errors`, 24 passed), 0 in the panel                                                                      |
| 9   | highlights aligned | every outline within 1 px: 8,060 checks on 24 pages, 780 of them after inner-container scroll on 9 pages (`pnpm test:alignment`, 25 passed) |
| 10  | overrides survive  | 100% on all 24 pages; scans saved by engines 0.3.0 and 0.9.0 still open, take overrides and export (new tests, `fixtures/legacy-analyses`)  |
| 11  | exports validate   | `pnpm atlas schema` matches; every export in the unit and E2E tests validates against `schemas/inventory-v2.schema.json`                    |
| 12  | permissions        | `component-atlas-0.1.0-chrome.zip`: `activeTab`, `scripting`, `sidePanel` only; installs unpacked (Chromium loads it, the panel renders)    |

Eval unchanged: macro F1 0.801 against the baseline's 0.801 (+0.000) over the 24 pages.

## Scans saved by older builds

A tester who ran an earlier build keeps its history. The analysis schema only gained optional
fields since the history shipped (engine 0.3.0), so old records still parse, and the panel never
assumes the inputs a newer engine adds. Checked with the real output of engines 0.3.0 and 0.9.0
on one corpus page (`fixtures/legacy-analyses`): a version 1 database with a 0.3.0 scan opens and
loads it; both analyses take a full override log and export valid JSON and Markdown; overrides made
on the 0.3.0 scan re-attach to the 0.9.0 one or are listed as unmatched, never dropped. By hand, the
same overrides on engine 0.10.0's scan of the page: 5 of 6 re-attached, 1 listed as unmatched.

## Dogfooding

The built extension, through the E2E harness (`scanCorpusPage`, the panel 400 px wide), on 9
pages: one per category (shop-allbirds, saas-stripe, docs-python, news-bbc, dash-mui) and the 4
fresh ones (saas-supabase, docs-react, news-verge, dash-tabler). On each: the scan, the list and
its counts, a Medium component's detail view, a JSON export, Capture all and its thumbnails, the
history, and the panel's console.

| Checked                       | Found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bands                         | Medium is now the larger band on 8 of 9 pages (e.g. shop-allbirds 21 Medium, 7 High). **Fixed:** the detail view showed "Medium (0.91)" with no reason, while High components can score 0.80; since engine 0.10 a High score named by a guess is Medium. It now says why, below.                                                                                                                                                                                                                                                    |
| Thumbnails                    | **Fixed:** on shop-allbirds a region dialog covers the page, so Capture all scrolled the whole page and captured none of 40 thumbnails, leaving hatched boxes and no word. The panel now says so, and what was in the way, below.                                                                                                                                                                                                                                                                                                   |
| Thumbnails (harness, fixed)   | Capture all left many out with no dialog: docs-python 43 of 51, docs-vue 14 of 15, dash-mui 18 of 18, saas-stripe 13 of 50, news-bbc 4 of 21. The test harness, not the capturer: the corpus window was the viewport's size, so the real side panel and browser UI hid all but its top-left 1054 x 805 px of 1440 x 900, and `captureVisibleTab` captured only that. With the window fitted (`fitWindowToViewport`): 0, 2, 8, 3 and 0 left out, all in inner scroll boxes, under covers or in a fixed sidebar's own scroll (below). |
| Names                         | Numbered look-alikes (Label2 … Label10 on shop-allbirds, Function2/3 on docs-python) and class-derived names (Pnbklw0, Muichartssurface). Engine naming, not changed here; the changelog tells testers to rename.                                                                                                                                                                                                                                                                                                                   |
| Filters, sorting, empty state | The list keeps the engine's order (most instances first) and shows no band, by design; not changed (no redesign). Search and the Hidden toggle were not exercised in the dogfood; `persistence.spec.ts` covers both. The empty-search message has no test and was not checked. The thumbnails' pending placeholders showed before Capture all, as expected.                                                                                                                                                                         |
| Export, history               | JSON downloads on every page and validates; History lists the scan with its counts. No issue.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Errors                        | 0 panel errors on all 9 pages. The page logs only the replay's aborted requests, which `pnpm test:page-errors` separates from the extension's.                                                                                                                                                                                                                                                                                                                                                                                      |

### The fixes

- **Why a component is Medium.** `highShortfall` (engine, beside `confidenceBand`, the same rule
  and thresholds; no detection change) says what keeps a Medium component out of High: its score
  under 0.80, a name that is a guess or not its own, or both. The detail view prints it under the
  band: "Not High: its name is a guess or not its own." A band an older engine set by another rule
  gets no reason rather than a wrong one. Tests: `confidence.test.ts`, `confidence-copy.test.ts`.
- **When Capture all captures nothing.** The capturer records what was in the way of each subject
  it could not reach (from the page's own obstruction check), the thumbnail session keeps a report
  of the last Capture all, and the panel shows a notice when it captured none: with advice when
  most were covered ("close the dialog") or clipped ("scroll that box"). A partial shortfall shows
  no notice: a few left out is ordinary, and each placeholder already says why on hover. The notice
  goes once a later capture takes a thumbnail. Tests: `capturer.test.ts`,
  `thumbnail-session.test.ts`, `capture-all-report.test.ts`, and an E2E test with a dialog over
  the page (`thumbnails.spec.ts`).
- **`pnpm zip` after a version bump.** `verify-package.ts` required exactly one `*-chrome.zip` in
  `.output/`, which is never cleaned, so the first `pnpm zip` at 0.1.0 would have failed beside
  the 0.0.1 package. It now checks the package of `package.json`'s version, by the name WXT gives it
  (`STORE_ARTIFACT_TEMPLATE`, shared with `wxt.config.ts`), and that the manifest carries that
  version in a form Chrome accepts. Tests: `store-manifest.test.ts`.

## Not verified

- No person used the panel: the dogfooding is scripted. Gate 1 is the first human use.
- The real side panel (Playwright opens the panel page in a tab of its own window) and branded
  Chrome; Chrome for Testing 159 was used throughout.
- Pages behind a sign-in, and live sites: the corpus is replayed from archives recorded on
  2026-11-30.
- The labels are still AI-reviewed, not human-reviewed (items 1–4).

## Follow-ups

- **Capture all coverage (done).** Cause: the E2E harness. Playwright laid corpus pages out at
  1440 x 900 in a window of that size, the toolbar click opened Chrome's real side panel in it
  (about 386 px) and the browser UI took about 95 px, so `captureVisibleTab` returned only the top
  left 1054 x 805 px. The capturer already crops to that (`capturedArea`), so whatever lay right or
  below was never capturable; in Chrome as users run it the viewport is what the window shows. Fix:
  `ExtensionBrowser.fitWindowToViewport`, called by `openCorpusPage`; E2E test in
  `thumbnails.spec.ts`. No capturer change. Left out after the fix, all genuine: dash-mui 8 (its
  content scrolls in an inner box the window cannot scroll, or is covered), saas-stripe 3 (clipped
  by an overflow box), docs-vue 2 (below the fold of the fixed sidebar's own scroll).
