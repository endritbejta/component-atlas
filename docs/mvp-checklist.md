# MVP checklist (plan §10)

Where each item of the plan's MVP definition of done stands, measured on the reference laptop
(see `fixtures/bench/reference.json` for the machine). Updated by task 10, 2026-11-30; items 1–4
updated by task 11, 2026-11-30, with all 20 pages labelled as drafts; items 2–7 updated by task 12,
2026-12-02, engine 0.4.0, still measured on draft labels.

Status: **pass** (measured and met), **fail** (measured and not met), **blocked** (cannot be
measured or met yet; says on what).

| #   | Item (§10)                                                                                        | Target                             | Measured now                                                                                                                                                                                                                                                       | How to measure                                                                         | Status                                 |
| --- | ------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | A labelled corpus of 20 pages, 4 each of e-commerce, SaaS, docs, news and dashboards              | 20 pages with reviewed labels      | 20 pages captured and labelled (4 per category, 6 held out), all `draft`, none reviewed                                                                                                                                                                            | `pnpm atlas eval` (the `labels` column), `pnpm label`                                  | **blocked** on the user's label review |
| 2   | B-cubed precision for clusters with 2+ instances                                                  | ≥ 0.80                             | 0.743 (macro, 20 draft pages; tuning 0.768, held-out 0.684), was 0.592. On tuning, keeping only components scored ≥ 0.78 gives P 0.821, R 0.711 (not shipped, see below)                                                                                           | `pnpm atlas eval`                                                                      | **blocked** on the user's label review |
| 3   | B-cubed recall for clusters with 2+ instances                                                     | ≥ 0.70                             | 0.780 (macro, 20 draft pages; tuning 0.765, held-out 0.817), was 0.838                                                                                                                                                                                             | `pnpm atlas eval`                                                                      | **blocked** on the user's label review |
| 4   | High-confidence components named as a reviewer accepts                                            | ≥ 60%                              | High band: 55% of matched High components (24% of all High) on tuning, ≈51% (≈25%) held-out (rescored at the last held-out check); was 42% (15%) and 49% (24%). All bands: 45% of matched components (micro), 43% (macro), was 38% and 37%                         | `pnpm atlas eval` (`names µ`, `names M`)                                               | **blocked** on the user's label review |
| 5   | A 5,000-element page scans in time (median of 5 runs)                                             | < 2 s                              | 675 ms median, 683 ms p95 (`large-page.html?elements=5000`, 5,056 elements; main measured 634 ms in the same session); every corpus page up to 5,000 elements 362–582 ms                                                                                           | `pnpm bench`                                                                           | **pass**                               |
| 6   | A 20,000-element page scans in time (median of 5 runs)                                            | < 6 s                              | 1,179 ms median, 1,195 ms p95 (`elements=20000`, 20,045 elements; main 1,188 ms); corpus pages of 5,000–7,340 elements 451–649 ms                                                                                                                                  | `pnpm bench`                                                                           | **pass**                               |
| 7   | No scan-induced main-thread task over 50 ms                                                       | 0 tasks > 50 ms, page and panel    | None over 50 ms in any of 110 scans (22 pages × 5), on the page or in the panel (re-measured by task 12). Before task 10 the panel had 62 ms (5k) and 188 ms + 86 ms (20k) tasks                                                                                   | `pnpm bench` (the `page` and `panel` columns)                                          | **pass**                               |
| 8   | Zero page JavaScript errors attributable to the extension across the corpus                       | 0 on all 20 pages                  | 0 on all 20 pages (scan, hover, pin, X-ray, detail view, thumbnails, Capture all), against a baseline replaying the same scrolls; 0 errors in the panel                                                                                                            | `pnpm test:page-errors`                                                                | **pass**                               |
| 9   | Highlights stay aligned after scrolling, window resize and inner-container scroll on all 20 pages | every outline within 1 px          | Every outline within 1 px on all 20 pages: 12,001 outline checks at first draw, after window scroll, after resize and (770 of them) after inner-container scroll, which 6 pages allow (a container holding a listed component); the synthetic page covers the rest | `pnpm test:alignment`                                                                  | **pass**                               |
| 10  | Overrides survive a rescan of an unchanged page                                                   | 100% re-applied                    | 100%: every component of all 20 corpus pages renamed (every third hidden) re-attaches by id; a rename survives a rescan in the browser                                                                                                                             | `pnpm test:unit` (`overrides-corpus.test.ts`), `pnpm test:e2e` (`persistence.spec.ts`) | **pass**                               |
| 11  | Exports validate against the published JSON Schema                                                | every export valid                 | `schemas/inventory-v2.schema.json` published; golden exports with and without thumbnails, and exports downloaded in the E2E tests, validate with Ajv; drift test passes                                                                                            | `pnpm atlas schema`, `pnpm test:unit`, `pnpm test:e2e`                                 | **pass**                               |
| 12  | Install-time permissions limited to `activeTab`, `scripting`, `storage` and `sidePanel`           | exactly these, no host permissions | `component-atlas-0.0.1-chrome.zip`: exactly `activeTab`, `scripting`, `storage`, `sidePanel`; no host or optional permissions, no content scripts. Warns: no icons                                                                                                 | `pnpm zip`                                                                             | **pass** (but see `storage` below)     |
| 13  | Chrome Web Store listing approved, with a privacy policy                                          | approved                           | Listing and privacy policy drafted (`docs/store-listing.md`, `docs/privacy-policy.md`); not submitted                                                                                                                                                              | the store's developer dashboard                                                        | **blocked** on the user (see below)    |

## What blocks the blocked items

- **Items 1–4: the labels.** All 20 pages have labels, all drafts written by the tool sessions
  from DOM selectors and screenshots, never from engine output (10 in task 4, 10 in task 11). Task
  12 tuned precision and naming against the draft tuning set anyway, with general rules only, and
  confirmed the gains on the held-out set (three looks, logged); its numbers above may move once
  the labels are reviewed (`pnpm label`, then mark each page `reviewed`;
  `docs/label-review-guide.md` says what to check first on each page and lists the label errors
  tuning turned up).
- **Item 2 is not met yet** (0.743 against 0.80). On the tuning pages, dropping components scored
  below a confidence cut traces this curve (macro P / R / F1): 0 → 0.768 / 0.765 / 0.754;
  0.7 → 0.777 / 0.751 / 0.752; 0.75 → 0.799 / 0.729 / 0.753; 0.78 → 0.821 / 0.711 / 0.753;
  0.8 → 0.857 / 0.621 / 0.694; 0.85 → 0.891 / 0.523 / 0.641. A cut near 0.78 would meet items 2 and 3
  together on the tuning pages, but the held-out set was spent on the engine changes, so it is not a
  default: validate it on reviewed labels first.
- **Item 4 is not met yet.** Matched names rose from 36% to 47% on the tuning pages but not on the
  held-out ones (42% under 0.3.0, 41% now): there the new naming rules add 2 points (39% without
  them), and the precision changes shift which components match. A recalibration of the confidence
  bands that raised High precision on the tuning pages did not hold on the held-out set (High
  matched 48% against 49% before, High names 27% against 51% of matched) and was reverted, so the
  bands are still 0.3.0's.
  Most remaining misses are names only the page's words would give (WishlistButton, ListenButton,
  StoryRow), which plan §6.9's deterministic rules do not read.
- **The 20-page numbers are lower than the 10-page ones** (macro P 0.643 → 0.592, R 0.884 → 0.838,
  names 46% → 37%) because the new pages were added, not because anything regressed: the original
  10 score exactly as before (macro F1 0.709 against the baseline). The new pages are larger and
  denser (shop-gymshark, news-npr, saas-stripe) and split one site class into several components
  where the layouts differ (news-techcrunch, news-npr), which the engine merges.
- **The baseline covers all 20 pages** (macro F1 0.667, engine 0.3.0), so the regression rule
  now guards the new pages too. Engine 0.4.0 scores 0.743 against it, with no page down more than
  0.013. Update it only with the user's go-ahead (`pnpm atlas eval --update-baseline`).
- **Item 13: the submission**, which needs the publisher's developer account, and three things
  only the publisher can decide or supply:
  - the icons (16, 32, 48 and 128 px): the package has none, and the listing needs the 128 px one;
  - the `storage` permission: requested, but nothing uses `chrome.storage` (the history is
    IndexedDB, which needs no permission), and reviewers reject unused permissions. Remove it, or
    keep it with a use; `docs/store-listing.md` has the details;
  - a public URL for the privacy policy, and its contact line.

## Notes on the measurements

- **Scan times** are from the click to the inventory's first painted frame, with the panel in its
  own window so the page stays visible, as it does beside the real side panel. Corpus pages are
  replayed offline from archives recorded on 2026-11-30 (`pnpm capture --list fixtures/corpus.txt
--archive`); the benchmark records each archive's SHA-256.
- **Page errors** compare each page with and without the extension, both replayed from the same
  archive; requests the archive lacks are aborted, so "Failed to load resource" console messages
  are left out on both sides. An error naming the extension's code always counts.
- **Alignment** compares each outline, read from the overlay's closed shadow root through CDP,
  with its instance's `getBoundingClientRect()` as the page script measures it, for the four
  largest components of each page and the components inside its main inner scroll container.
  Known limit: the overlay draws under the browser's top layer, so outlines of instances in an
  open modal `<dialog>` or popover are covered by it, although in the right place.
