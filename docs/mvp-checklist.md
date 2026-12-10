# MVP checklist (plan §10)

Where each item of the plan's MVP definition of done stands, measured on the reference laptop
(see `fixtures/bench/reference.json` for the machine). Updated by task 10, 2026-11-30; items 1–4
updated by task 11, 2026-11-30, with all 20 pages labelled as drafts; items 2–7 updated by task 12,
2026-12-02, engine 0.4.0, still measured on draft labels; items 12 and 13 updated by task 14,
2026-12-03 (store readiness); item 4 updated by task 15, 2026-12-05, engine 0.5.0 (names from the
page's words), still on draft labels, with four fresh held-out pages; items 2–4 updated by task 16,
2026-12-06, engine 0.6.0 (confidence that predicts a real component, Low left out), still on draft
labels; items 1–4 updated by task 17, 2026-12-06, engine 0.6.0 unchanged, after the user's
labelling convention (buttons, table rows, badges, inputs, chips and button-links inside a
component are components) was applied to all 24 drafts. Items 2–4 updated by task 18, 2026-12-07, engine 0.7.0
(grouping: small controls, card layouts), still on draft labels. Items 2–4 updated by task 19,
2026-12-10, engine 0.8.0 (the fresh pages' gap: code lines, icon tiles, CSS pictures, status
dots; names by placement, stat cards, card links), still on draft labels.

Status: **pass** (measured and met), **fail** (measured and not met), **blocked** (cannot be
measured or met yet; says on what).

| #   | Item (§10)                                                                                        | Target                                 | Measured now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | How to measure                                                                         | Status                                 |
| --- | ------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | A labelled corpus of 20 pages, 4 each of e-commerce, SaaS, docs, news and dashboards              | 20 pages with reviewed labels          | 20 pages captured and labelled (4 per category, 6 held out) plus 4 fresh held-out pages, all `draft`, none reviewed. Task 17 applied the user's convention for pieces inside a component, additively: 26 components and 222 instances on 12 pages (`check-labels --against main` passes on all 24)                                                                                                                                                                                                                                                                                         | `pnpm atlas eval` (the `labels` column), `pnpm label`                                  | **blocked** on the user's label review |
| 2   | B-cubed precision for clusters with 2+ instances                                                  | ≥ 0.80                                 | 0.817 → **0.818** (macro, 20 draft pages, engine 0.7.0 → 0.8.0; the fresh 4 are not in it); tuning 0.827 → **0.829**, held-out 0.794 → 0.795, fresh held-out 0.659 → **0.768**. Code-editor lines, icon tiles and CSS-drawn pictures are no longer components (saas-supabase P 0.615 → 0.800, docs-react 0.447 → 0.699). `minConfidence` stays 0.6: at 0.65 the held-out set reaches 0.810 / 0.770 but the fresh set's recall falls to 0.619. Two precision rules were reverted because B-cubed over the union of nodes lowers recall when noise is removed (README, "Engine 0.8 results") | `pnpm atlas eval`                                                                      | **blocked** on the user's label review |
| 3   | B-cubed recall for clusters with 2+ instances                                                     | ≥ 0.70                                 | 0.769 → **0.769** (macro, 20 draft pages); tuning 0.766 → **0.765**, held-out 0.778 → 0.778, fresh held-out 0.711 → **0.696** (below 0.70, partly the union effect: removed noise counted as recalled). dash-tabler's avatars and status dots are candidates now (R 0.470 → 0.492); news-verge GalleryArrow and dash-adminlte's pseudo-element Checkbox are still missed                                                                                                                                                                                                                   | `pnpm atlas eval`                                                                      | **blocked** on the user's label review |
| 4   | High-confidence components named as a reviewer accepts                                            | ≥ 60%                                  | High band, engine 0.7.0 → 0.8.0: names over all High 44% → **47%** tuning, 40% → 40% held-out, 40% → **44%** fresh; over matched High 66% → **71%**, 59% → 59%, 62% → **67%**. High matches a label 67% → 67%, 68% → 68%, 64% → 67% (178 / 65 / 54 components). All bands (µ / M): 59% / 59% tuning, 44% / 43% held-out, 56% / 53% fresh. Navigations named by where they sit, stat cards and card links; the held-out set has none of these and does not move                                                                                                                             | `pnpm atlas eval` (`names µ`, `names M`)                                               | **blocked** on the user's label review |
| 5   | A 5,000-element page scans in time (median of 5 runs)                                             | < 2 s                                  | 675 ms median, 683 ms p95 (`large-page.html?elements=5000`, 5,056 elements; main measured 634 ms in the same session); every corpus page up to 5,000 elements 362–582 ms                                                                                                                                                                                                                                                                                                                                                                                                                   | `pnpm bench`                                                                           | **pass**                               |
| 6   | A 20,000-element page scans in time (median of 5 runs)                                            | < 6 s                                  | 1,179 ms median, 1,195 ms p95 (`elements=20000`, 20,045 elements; main 1,188 ms); corpus pages of 5,000–7,340 elements 451–649 ms                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `pnpm bench`                                                                           | **pass**                               |
| 7   | No scan-induced main-thread task over 50 ms                                                       | 0 tasks > 50 ms, page and panel        | None over 50 ms in any of 110 scans (22 pages × 5), on the page or in the panel (re-measured by task 12). Before task 10 the panel had 62 ms (5k) and 188 ms + 86 ms (20k) tasks                                                                                                                                                                                                                                                                                                                                                                                                           | `pnpm bench` (the `page` and `panel` columns)                                          | **pass**                               |
| 8   | Zero page JavaScript errors attributable to the extension across the corpus                       | 0 on all 20 pages                      | 0 on all 20 pages (scan, hover, pin, X-ray, detail view, thumbnails, Capture all), against a baseline replaying the same scrolls; 0 errors in the panel                                                                                                                                                                                                                                                                                                                                                                                                                                    | `pnpm test:page-errors`                                                                | **pass**                               |
| 9   | Highlights stay aligned after scrolling, window resize and inner-container scroll on all 20 pages | every outline within 1 px              | Every outline within 1 px on all 20 pages: 12,001 outline checks at first draw, after window scroll, after resize and (770 of them) after inner-container scroll, which 6 pages allow (a container holding a listed component); the synthetic page covers the rest                                                                                                                                                                                                                                                                                                                         | `pnpm test:alignment`                                                                  | **pass**                               |
| 10  | Overrides survive a rescan of an unchanged page                                                   | 100% re-applied                        | 100%: every component of all 20 corpus pages renamed (every third hidden) re-attaches by id; a rename survives a rescan in the browser                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `pnpm test:unit` (`overrides-corpus.test.ts`), `pnpm test:e2e` (`persistence.spec.ts`) | **pass**                               |
| 11  | Exports validate against the published JSON Schema                                                | every export valid                     | `schemas/inventory-v2.schema.json` published; golden exports with and without thumbnails, and exports downloaded in the E2E tests, validate with Ajv; drift test passes                                                                                                                                                                                                                                                                                                                                                                                                                    | `pnpm atlas schema`, `pnpm test:unit`, `pnpm test:e2e`                                 | **pass**                               |
| 12  | Install-time permissions limited to `activeTab`, `scripting`, `storage` and `sidePanel`           | none beyond these, no host permissions | `component-atlas-0.0.1-chrome.zip`: exactly `activeTab`, `scripting`, `sidePanel` (`storage` removed: unused, the history is IndexedDB); no host or optional permissions, no content scripts; icons of 16, 32, 48 and 128 px, checked; no warnings                                                                                                                                                                                                                                                                                                                                         | `pnpm zip`, `pnpm test:unit` (`store-manifest.test.ts` pins the set)                   | **pass**                               |
| 13  | Chrome Web Store listing approved, with a privacy policy                                          | approved                               | Listing, privacy policy, placeholder icon and three screenshots ready (`docs/store-listing.md`, `docs/privacy-policy.md`, `pnpm icons`, `pnpm store:screenshots`); not submitted                                                                                                                                                                                                                                                                                                                                                                                                           | the store's developer dashboard                                                        | **blocked** on the user (see below)    |

## What blocks the blocked items

- **Items 1–4: the labels.** All 20 pages have labels, all drafts written by the tool sessions
  from DOM selectors and screenshots, never from engine output (10 in task 4, 10 in task 11). Task
  12 tuned precision and naming against the draft tuning set anyway, with general rules only, and
  confirmed the gains on the held-out set (three looks, logged); its numbers above may move once
  the labels are reviewed (`pnpm label`, then mark each page `reviewed`;
  `docs/label-review-guide.md` says what to check first on each page and lists the label errors
  tuning turned up).
- **Task 19 (engine 0.8.0)** closed most of the fresh pages' precision gap (0.659 → 0.768) with
  rules for structures the tuning set barely has (README, "Engine 0.8 results"), and found that
  the eval's B-cubed over the union of nodes counts removed noise as lost recall: two precision
  rules were reverted for it, and per-side B-cubed (precision over predicted nodes, recall over
  labelled ones) is proposed as its own task. The baseline is engine 0.7.0 (macro F1 0.763),
  re-recorded with the user's go-ahead.
- **Item 2 is closest:** precision passes on the tuning pages (0.820) since the convention was
  applied, but not on the 20 baseline pages (0.798) nor the held-out sets (0.748, 0.661). Before
  task 17, engine 0.6.0 had left Low components out (`minConfidence` 0.6) and raised tuning
  precision from 0.766 to 0.796. Higher cuts were measured then on `main`'s labels (0.65 → 0.811 /
  0.734 / 0.763 tuning, failing the regression rule on docs-python). What blocks it now: grouping
  errors (splits of one labelled component into look-alikes, merges of card layouts, listed in the
  README's "Engine 0.6 results"), the held-out pages' lower precision (news-techcrunch 0.575,
  saas-tailwindcss 0.497, docs-react 0.449) and the unreviewed labels.
- **Item 3 still passes on every set** (0.730, 0.781, 0.710) but with less margin: the engine does
  not predict three kinds of the newly labelled pieces at all: text-only tags (news-bbc
  CategoryTag, 17), empty indicator dots (dash-tabler StatusDot, 13) and custom checkboxes
  (dash-adminlte, 6; dash-mui, 21, labelled before). That is the proposed next engine task.
- **Item 4 is not met yet.** Over matched High components names pass on all three sets (68%,
  60%, 63%). Over all High components they cannot reach 60% while only about 66% of High
  components match a label: the convention raised the match rate on the tuning pages from 61% to
  66%, but the rest are single-instance regions, splits and engine noise (task 16's diagnosis),
  not pieces the labels leave out. Task 15's naming notes still apply. All labels are still
  drafts.
- **The 20-page numbers are lower than the 10-page ones** (macro P 0.643 → 0.592, R 0.884 → 0.838,
  names 46% → 37%) because the new pages were added, not because anything regressed: the original
  10 score exactly as before (macro F1 0.709 against the baseline). The new pages are larger and
  denser (shop-gymshark, news-npr, saas-stripe) and split one site class into several components
  where the layouts differ (news-techcrunch, news-npr), which the engine merges.
- **The baseline is engine 0.6.0 on all 24 pages** (macro F1 0.742), re-recorded by task 17 with
  the user's go-ahead after the convention change, the fresh held-out pages included for the first
  time; it was engine 0.4.0 on 20 pages (macro F1 0.743). Update it again only with the user's
  go-ahead (`pnpm atlas eval --update-baseline`).
- **Item 13: the submission.** The package is ready: three permissions, icons, no warnings from
  `pnpm zip`, and the listing, privacy policy and screenshots are drafted. What only the publisher
  can do is listed under "Ready to submit" in `docs/store-listing.md`: the developer account, the
  privacy policy at a public URL with its contact line, the final icon if the placeholder is
  replaced, and the upload of the zip and screenshots.
- **Item 12 and the plan.** Plan §10 lists `storage` among the allowed permissions; the package
  now requests a subset of that list, which meets "limited to". Removing `storage` from the plan's
  wording is the user's call.
- **Gate 1 (plan §11) also needs users:** 6 of 10 target users saying they would use it weekly,
  with a median of 5 or fewer corrections per page. `docs/gate-1-validation.md` is the kit:
  install, a 15-minute session, a neutral questionnaire and a results table. Nothing to measure
  until the sessions are run.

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
