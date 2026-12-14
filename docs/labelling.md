# Labelling guide

Ground truth for the detection eval lives in `fixtures/pages/<slug>/labels.json` (format:
`packages/schema/src/labels.ts`). The metrics are only as good as these files, so the rules below
keep different people's labels comparable.

## The one rule

**Label what the page shows, never what the engine found.** Work from the screenshot and the DOM.
Keep the atom overlay (`A`) off while labelling. Use it afterwards to see where the engine disagrees,
and never to copy its groups: labels copied from the engine would score the engine against itself.

## What counts as a component

- **A reusable unit a designer would name.** Cards, list rows, nav items, buttons, badges, form
  fields, callouts, code blocks, headers and footers.
- **Variants are one component.** Colour, size, state (active, done, current), and an optional
  part (a badge on some cards) are variants: label them as one component. If the site itself names
  two layouts as different components (BBC's `london-card` and `dundee-card`), label them apart
  and put the site's names in the synonyms. A site that draws every story with one class and
  layout modifiers (TechCrunch's `loop-card--horizontal`, The Verge's content cards, NPR's
  `c-promo-card--presentation-*`) still has different components where a designer asks for the
  layouts by different names (a hero card, a story row, a headline item): label them apart (decided
  by the user in task 21).
- **Compositions of one primitive are labelled by composition.** A stat card and a chart card built
  on the same `Card` are two components, because a designer would ask for them by different names.
- **Parts are not components.** The image, title, price and stock line of a product card belong to
  the card. The pieces listed under "Pieces inside a component" below are the exception: they are
  components wherever they repeat.
- **Typography is not a component.** Leave out headings, paragraphs, inline links and inline code.
  Unpainted meta text in a card (a timestamp, a byline, a comment count, a ★ 4.4 rating) is
  typography too, and a part of its card (decided by the user in task 21).
- **Avatars and flags are components** (decided by the user in task 21): a user photo or a country
  flag is a media component, labelled wherever it repeats, inside a row or card or not. Icons stay
  parts (below).
- **Single instances are welcome but optional.** Label a site header or a breadcrumb if it is
  clearly a component. A single instance never hurts B-cubed, but it helps the component-level
  matching.

## Pieces inside a component

Decided by the user in task 17 (2026-12-06), after task 16 found that most High-confidence
components the drafts missed were pieces inside another component. These pieces are components of
their own, labelled wherever they repeat, inside a card or not:

| Piece                                  | Example in the corpus                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Buttons**, icon buttons included     | AddToBasketButton in each product card (shop-books-toscrape), ToggleCaptionButton (news-npr) |
| **Table rows**                         | TableRow (dash-tabler, docs-python), CalendarWeekRow (dash-adminlte)                         |
| **Header rows** repeated across tables | TableHeaderRow, one per table (dash-tabler 4, dash-vuestic 2, docs-python 2)                 |
| **Badges and status pills**            | StatusDot in table rows (dash-tabler), RiskBadge (saas-stripe)                               |
| **Inputs**: checkboxes, radios, fields | the Checkbox in each TodoItem (dash-adminlte), SearchInput of QuickSearch (docs-python)      |
| **Chips and category tags**            | CategoryTag in story cards (news-bbc, news-techcrunch), LabelChip (saas-linear)              |
| **Links drawn as buttons**             | MoreInfoLink, the "More info" bar of each StatBox (dash-adminlte)                            |

**Icons are parts**, not components: a decorative icon, an icon tile on a stat card or an inline
glyph belongs to its parent. An icon the user clicks is an icon button, and so a button.

Edge cases:

- **A single button in a component** (one Send button in a chat card) is labelled only if it is
  an instance of a button kind that repeats on the page; a one-off button whose kind appears
  nowhere else stays unlabelled, as any other single instance may.
- **Buttons that differ only in text or icon** ("Send" and "Add item", `+` and `⋯`) are one
  component: the words are content, not a variant. Buttons that look different (a solid CTA and a
  ghost icon button) are two, unless the site names them as one component with variants.
- **A button that is the whole of its component** (the trigger row of an accordion item, the link
  that is a sidebar row) is not labelled again: label the component's box once.
- **Nested tables:** label the rows of each table; a row of the outer table and the rows of the
  table inside it are different nodes and may be different components. A table drawn for layout
  (docs-python's built-in index, one tall row in four columns) has no repeated rows to label; its
  header row still counts when other tables' header rows are labelled.
- **Grids drawn as tables** (a calendar) are tables: label the week rows.
- **Product mock-ups** follow the depth the page's draft already chose: where it labels the drawn
  app's units (saas-linear, saas-stripe), the pieces above are labelled inside them too; where it
  treats mock-ups as illustrations (saas-supabase), they stay unlabelled. Other repeated units of
  the mock-up (Linear's chat messages and activity rows, Tailwind's property tiles) are not added:
  only the unit kinds the draft chose, and the pieces above inside them (confirmed by the user in
  task 21). UI painted into an image (saas-tailwindcss' dark-mode demo) is not in the DOM and
  cannot be labelled.
- **Collapsed or off-canvas copies** (gymshark's 1 px page links, allbirds' off-canvas menu) are
  not labelled, as for any hidden node.

## Which node to label

- **The node whose box is the component**: the tightest element that contains all of it and is
  what you would select in DevTools (`article.product_pod`, not the grid cell `li` around it).
- **A wrapper and its only child of the same size are one box.** The eval treats them as one, so
  either is fine, but never label both. "The same size" means within 1 px, as the eval's wrapper
  rule has it.
- **A link inside a bigger, unpainted wrapper** (a footer `li` stretched to its column around a
  short `a`, a nav `li` with padding around its link, a text `span` inside a padded link): label
  the link or button, the tightest box that holds all of the item (decided by the user in task 21).
  A wrapper that paints the row (a background, a border) is the component's box instead.
- **Nesting is allowed:** a card and the button inside it are two nodes in two components. Each
  node belongs to at most one component.
- **A component with no single root** (Hacker News stories are two table rows) is labelled as two
  components, with a note.

## Edge cases

- **Below the screenshot.** Captures stop at 10,000 px. Nodes further down are drawn from snapshot
  rects over a hatched area. Label them from their structure, text and classes; the Inspector shows
  all three.
- **Carousels.** Slides outside the viewport are instances the page renders: label them.
- **Product mock-ups** (Linear's app screenshots made of real DOM) are rendered UI. Label their
  clearly repeated units, and say in the page notes how far you went.
- **Hidden menus and dialogs** are not candidates and are not labelled.
- **Visually hidden and off-screen nodes** (`sr-only` text, slides parked above the page) are not
  labelled either: nobody sees them on the screenshot.

## Writing labels from selectors

Labels point at node indices; you think in DevTools selectors. `pnpm atlas select` turns one into
the other, from the frozen snapshot alone (tags, classes and the kept attributes `type`, `href`,
`aria-label`, `data-testid`, `name`; never text, `id` or other attributes):

```bash
pnpm atlas select fixtures/pages/news-hn 'tr.athing'
```

It prints the matching ids, ready for `instances`, and one line per match with its box, selector
path and text, to check against the screenshot. It never runs the engine. Record the selector in
the component's `notes` (`Draft: tr.athing`), so a reviewer can re-run it.

`pnpm atlas add-component` does both steps at once: it resolves the selector the same way, writes
the component with the selector in its notes, and refuses, writing nothing, anything
`check-labels` would flag on the new nodes or any node another component already has:

```bash
pnpm atlas add-component fixtures/pages/news-npr 'button.toggle-caption' \
  --id toggle-caption-button --name ToggleCaptionButton --category control --synonym IconButton
```

`--nodes 12,40` pins ids where no selector fits, `--unlabelled-only` lets a broad selector skip
nodes already labelled, `--extend <id>` adds instances to an existing component (appending to its
notes), and `--notes` says why.

## Checking labels

```bash
pnpm atlas check-labels [--page <slug>] [--against <git-ref>]
```

Checks every `labels.json` under `fixtures/pages` (in the eval corpus or not) and exits 1 on a
problem. Beyond the schema (unique ids, no node in two components, every index in range) and the
snapshot hash, it flags labelled nodes that are inside a hidden menu or dialog, have an empty box,
lie above or left of the page (`sr-only`, parked slides), or share their box with a labelled
ancestor (a wrapper and its only child labelled twice). A corpus page without labels fails too.
`pnpm test:unit` runs the same check over the committed corpus.

`--against main` also diffs each page with its labels at that ref and fails any change that is
not an addition: a component removed or renamed (its id gone), its name, synonyms or category
changed, an instance dropped, its notes or the page notes rewritten rather than extended, or the
status, reviewer or snapshot changed. Use it whenever a change may only add labels, as task 17's
convention did; a review that fixes labels is not additive and does not use it.

## Reviewing the labels

All 24 files in the eval corpus (`fixtures/eval-corpus.json`) were written as drafts from DOM
selectors chosen while reading each screenshot, never from engine output, and every component's
`notes` gives its selector. In task 21 (2026-12-12) all 24 were reviewed by an AI pass, at the
user's request: `status` is `reviewed`, `reviewedBy` is `Claude (AI pass)` and `reviewerKind` is
`ai`. No page has a human review yet. [`docs/ai-review-pass.md`](ai-review-pass.md) says what the
pass changed and why; the decisions themselves are in `fixtures/review-plans/`, one file per page,
applied through the label server by `pnpm label:apply` (below). The eval reports AI-reviewed and
human-reviewed pages as separate groups and never pools them.

A human review goes over the AI pass with the review mode of `pnpm label`:

```bash
pnpm label
```

[`docs/label-review-guide.md`](label-review-guide.md) is the guide: a queue per page of the
suspected errors (`fixtures/review-items.json`) and every component, worked by keyboard with
undo; then, on a reviewed page, a verdict on each name the engine gave a High component that
matches no label. It gives the suggested order and the time it takes (about 5½ hours for all 24
pages). The review writes `labels.json`, a `review.json` that freezes the draft it started from,
and `name-verdicts.json`, only on your actions. On an AI-reviewed page, any label edit turns the
page back into a draft; marking it reviewed (⇧R) signs it with your name and `reviewerKind`
`human`, and a name verdict you give replaces the AI's with yours. The guide's "Re-reviewing an AI
pass" section says how.

`pnpm label:apply` is the scripted route the AI pass used, through the same server routes as the
app (`GET`/`PUT /api/pages/:slug/review`, `POST /add-component`, `GET /names`):

```bash
pnpm label             # in one terminal
pnpm label:apply labels fixtures/review-plans/<slug>.json --server http://127.0.0.1:5178/
pnpm label:apply names fixtures/review-plans/<slug>.json --server http://127.0.0.1:5178/
```

A plan names its reviewer and kind, decides every review item with a note, lists each label edit
with a reason (written into the page notes), and gives a verdict, with a note unless accepted, on
every unmatched High component of one engine version. It refuses a page that is already reviewed,
an item left open, and an edit that changes nothing.

The editor (`?view=edit`, the Edit tab) is still there for free-form labelling of a new page. After
reviewing, run `pnpm atlas eval`: reviewed pages show as `relabelled` against the baseline, and two
tables report the reviewed name rate and what the review changed. Then run
`pnpm atlas eval --update-baseline` to accept their new scores.

## Held-out pages

`fixtures/eval-corpus.json` marks 6 of the 20 pages `held-out`, one or two per category:
shop-scrapeme-woo, shop-allbirds, saas-tailwindcss, docs-vue, news-techcrunch and dash-shadcn.

The first three (shop-scrapeme-woo, docs-vue, dash-shadcn) were chosen by task 4. Task 11 chose the
other three before writing any label or running the eval, by a content-blind rule: among the new
pages of a category, the one with the lowest `sha256(slug)`. SaaS and news had no held-out page, so
they got saas-tailwindcss and news-techcrunch; the third slot went to the lowest hash among the new
e-commerce, docs and dashboard pages, shop-allbirds. Do not move pages between splits after
seeing scores.

Look at the tuning set only while tuning thresholds. Check the held-out scores afterwards: a gain
on tuning pages that does not show on held-out pages is overfitting.

Task 16 looked at the held-out set once, in the same run as the fresh set's look 1 (below), after
all tuning: engine 0.5.0 macro P / R / F1 0.684 / 0.817 / 0.717 and High 95 (49% matched); engine
0.6.0 with `minConfidence` 0 gave 0.682 / 0.814 / 0.714, and with the default 0.6 cut 0.723 /
0.795 / 0.738, High 64 (66% matched).

## Fresh held-out pages

By task 15 the six held-out pages had been looked at after every tuning round, so they no longer
measure overfitting cleanly. `fixtures/eval-corpus.json` therefore marks a third split,
`fresh-held-out`, reported as its own group: saas-supabase, docs-react, news-verge and dash-tabler.

They were chosen before any label was written: one stable public page without a login, not already
in the corpus, for each of four categories. E-commerce was the one left out, as the only category
that already had two held-out pages. They were captured with extractor 0.3.0 (snapshot version 2),
so unlike the first 20 pages they carry `alt` and `title` text. Their labels are drafts, written
from the screenshot and the DOM only, never from engine output, and committed before any naming
change they are used to judge.

Look at them at most three times per piece of work, and log every look here with the engine
version and settings. `pnpm atlas eval --split fresh-held-out` shows only them; a plain
`pnpm atlas eval` shows them too, so it counts as a look.

| Look | Task | Engine      | Settings                                     | macro P / R / F1      | names µ / M | High: names all / matched        |
| ---- | ---- | ----------- | -------------------------------------------- | --------------------- | ----------- | -------------------------------- |
| 1    | 15   | 0.4.0       | defaults                                     | 0.623 / 0.747 / 0.647 | 49% / 48%   | 23% / 49% (77 High, 48% matched) |
| 2    | 15   | 0.5.0 draft | defaults (`textNameConsensus` 0.8)           | 0.623 / 0.747 / 0.647 | 47% / 46%   | 22% / 46%                        |
| 3    | 15   | 0.5.0       | defaults (`textNameConsensus` 0.8)           | 0.623 / 0.747 / 0.647 | 51% / 50%   | 25% / 51%                        |
| 1    | 16   | 0.6.0       | defaults (`minConfidence` 0.6)               | 0.660 / 0.715 / 0.645 | 53% / 51%   | 40% / 63% (50 High, 64% matched) |
| –    | 17   | 0.6.0       | defaults; re-measure after convention change | 0.661 / 0.710 / 0.640 | 53% / 51%   | 40% / 63% (50 High, 64% matched) |
| 1    | 18   | 0.7.0 draft | all changes, `mergeThreshold` 0.8            | 0.628 / 0.727 / 0.638 | 52% / 50%   | 41% / 62% (51 High, 67% matched) |
| 2    | 18   | 0.7.0 draft | all changes, `mergeThreshold` 0.85           | 0.661 / 0.700 / 0.635 | 52% / 50%   | 40% / 62% (53 High, 64% matched) |
| 3    | 18   | 0.7.0       | defaults (text-as-content reverted)          | 0.659 / 0.711 / 0.639 | 51% / 49%   | 40% / 62% (53 High, 64% matched) |
| 1    | 19   | 0.7.0       | defaults; diagnosis (error and loss reports) | 0.659 / 0.711 / 0.639 | 51% / 49%   | 40% / 62% (53 High, 64% matched) |
| 2    | 19   | 0.8.0 draft | defaults, all changes; ablation batch        | 0.826 / 0.637 / 0.698 | 57% / 54%   | 47% / 69% (51 High, 69% matched) |
| 3    | 19   | 0.8.0       | defaults (two changes reverted after look 2) | 0.768 / 0.696 / 0.713 | 56% / 53%   | 44% / 67% (54 High, 67% matched) |
| –    | 21   | 0.8.0       | defaults; draft labels (before the AI pass)  | 0.768 / 0.696 / 0.713 | 56% / 53%   | 44% / 67% (54 High, 67% matched) |
| –    | 21   | 0.8.0       | defaults; AI-reviewed labels (after)         | 0.732 / 0.739 / 0.714 | 55% / 52%   | 44% / 67% (54 High, 67% matched) |
| 1    | 22   | 0.9.0 draft | defaults; same-box frames still yield        | 0.737 / 0.760 / 0.727 | 53% / 52%   | 43% / 62% (56 High, 70% matched) |
| 2    | 22   | 0.9.0       | defaults (same-box frames stay, from tuning) | 0.742 / 0.759 / 0.728 | 55% / 53%   | 46% / 65% (57 High, 70% matched) |

Task 16's look 1 (2026-12-06) was one run, made after all tuning: engine 0.5.0 (`main`) as the
before, the 0.6.0 working tree with `minConfidence` 0, and the same with the cuts 0.6, 0.65 and
0.7. The cut 0.6, chosen beforehand as the Medium band's floor, became the default afterwards; the
row shows it. Nothing was changed after the look, so 0.6.0 is the looked-at engine.

Task 17's row is not a tuning look: no engine change followed it. It is the re-measure after the
labelling convention change (2026-12-06), one `pnpm atlas eval` on `main`'s labels and one on the
new labels, both after all labelling, with engine 0.6.0 unchanged. Of the four fresh pages only
news-verge (GalleryArrow) and dash-tabler (StatusDot, TableHeaderRow) gained labels. The same two
runs were the held-out set's re-measure: 0.723 / 0.795 / 0.738 before, 0.748 / 0.781 / 0.751 after
(news-techcrunch gained CategoryTag). The baseline was then re-recorded on all 24 pages.

Look 2 showed the first text-naming draft losing names. Three general causes were fixed before
look 3, each checked on the tuning pages first: a landmark is titled by its heading only when it
has one (a docs sidebar's first section title is not its name), a label with a number inside
("Last 7 days") shows a value and names nothing, and an "announcement" region is an
AnnouncementBar (a tuning page has one too). Look 3 is therefore not fully independent of look 2;
no fix reads a site's own strings.

Task 18 (2026-12-06) looked three times, each look one batch of runs on both held-out sets with
one change switched off at a time, so each change was judged on its own. The held-out set was
looked at in the same three runs: look 1 0.746 / 0.791 / 0.756, look 2 0.799 / 0.781 / 0.784,
look 3 0.794 / 0.778 / 0.781 (macro P / R / F1).

- Look 1 had every change with `mergeThreshold` 0.8, which helped the tuning pages (F1 0.791 →
  0.797) but cost the held-out set 0.012 (shop-scrapeme-woo −0.029): the threshold went back to
  0.85. Text read as content dropped news-verge's precision (0.685 → 0.567); counting a node's
  parts without its words, a rule checked on the tuning pages first, fixed it before look 2.
- Look 2: reading inline words as content rather than structure gave held-out +0.003 and fresh
  −0.004 (docs-react −0.011), so it was reverted as overfitting; the part count stays (it is what
  fixed news-verge). The small-control rules were neutral on both sets; the arrangement signal gave
  held-out +0.014 and fresh −0.002 and was kept.
- Look 3 is the plain `pnpm atlas eval` of the finished engine, for the report. Nothing changed
  after it. The fresh set has had its three looks for this task. One more plain
  `pnpm atlas eval` ran after a comment-only edit, as the regression check: its scores are
  identical to look 3, and nothing changed after it.

Task 19 (2026-12-10) looked three times. Before any change, `fixtures/eval-baseline.json` was
re-recorded at engine 0.7.0 with the user's go-ahead; its scores are task 18's look 3 exactly, so
that run was a re-measure, not a look.

- Look 1 is the diagnosis: one `pnpm atlas eval --split fresh-held-out` of engine 0.7.0 with its
  error report, plus per-cluster B-cubed loss and the High classification on the same run
  (README, "Engine 0.8 results"). The held-out set was not looked at.
- Look 2 is one batch on both held-out sets (the held-out set's look 1): every change on, each
  change off in turn, every change off, and `minConfidence` 0.65 and 0.7. Held-out macro P / R /
  F1: 0.794 / 0.778 / 0.781 all off, 0.802 / 0.776 / 0.784 all on. Two changes lowered the fresh
  set's F1 and were reverted: inline code and unpainted headings read as typography (−0.006) and an
  inline element's shadow read as text decoration (−0.009). Both raised precision, but removing
  unlabelled predicted nodes lowers B-cubed recall over the union of nodes (README).
- Look 3 is the plain `pnpm atlas eval` of the finished engine, for the report, and the held-out
  set's look 2: 0.795 / 0.778 / 0.781. One change followed it: a block holding a link is no line
  of text (the labelling tool's e2e test caught docs-python's footer being dropped as a candidate).
  The engine's components, bands and instances are byte-identical before and after it on all 24
  pages, so no look was spent on it. The fresh set has had its three
  looks for this task; the held-out set has one left.

Task 21's two rows are not tuning looks: no engine change followed them. They are the before and
after of the AI review pass, each one plain `pnpm atlas eval` with engine 0.8.0 unchanged. The
before ran on the draft labels before any label was changed, and its output was not read until all
24 pages had been reviewed and their name verdicts recorded; the label decisions were made from the
screenshot and the DOM only. The name step reads the engine's unmatched High components by
design. The held-out set was looked at in the same two runs (0.795 / 0.778 / 0.781 before, 0.785 /
0.766 / 0.771 after).

Task 22 (2026-12-13) looked twice, each look one plain `pnpm atlas eval` on all 24 pages after all
tuning on the 14 tuning pages, so each was also a look at the held-out set (look 1 0.773 / 0.770 /
0.766 macro P / R / F1, look 2 0.792 / 0.783 / 0.782). The baseline is engine 0.8.0 on the
AI-reviewed labels.

- Look 1 is the check of the finished draft, and its one failure was the diagnosis: shop-scrapeme-woo
  fell 0.915 → 0.793 because the draft moved a page-number `li` to the painted link of the same
  size inside it (the brief's "wrapper and child share one box and the child carries the paint"),
  while the label sits on the `li`. A census on the **tuning** pages decided the fix: where a list
  item and the painted control inside it are one box, the labels sit on the list item 85 times in
  93 (docs-angular's sidebar rows, news-npr's audio tools, dash-adminlte's page items). Keeping
  the frame whenever the boxes match took the tuning set from 0.819 to 0.829 macro F1 before look 2
  was taken. No rule reads a site's own strings.
- Look 2 is the plain `pnpm atlas eval` of the finished engine, for the report. After it, the
  self-review only restructured code (the declared category moved into the declaration table, a
  loop condition); one more plain `pnpm atlas eval` ran as the regression check, its scores
  identical to look 2, and nothing changed after it. The fresh set has one look left for this task,
  unused.

Two label questions came out of task 22, for the human review (the labels were not changed):

- **"A wrapper and its only child of the same size are one box. The eval treats them as one"** holds
  only for a wrapper with no role. A list item has the role `listitem`, so the eval scores an `li`
  and the link filling it as two nodes, and a label on either side is a miss for an engine that
  picks the other. The corpus labels both ways: the list item on most pages, the link on
  saas-stripe's CaseStudyCard (8), shop-gymshark's PageLink (4), news-npr's PillLink (3) and
  news-verge's SocialLink (5). Either the eval should merge a same-size `li` and its only child
  (as the sentence above says it does), or the convention should pick one side.
- **dash-adminlte Checkbox:** the label is on `div.icheck-primary` (32 × 20, cursor default); the
  pointer starts on the empty `label` inside it (29 × 22), whose `::before` draws the box. By the
  tightest-box rule and "what the user clicks", the `label` is the checkbox. Engine 0.9.0 reports
  the `label`, so the six instances count as missed and as noise.

Task 23 (2026-12-13) looked once: one plain `pnpm atlas eval` on all 24 pages after all tuning on
the 14 tuning pages, so it was the held-out set's and the fresh set's look 1 for this task (held-out
0.792 / 0.783 / 0.782 macro P / R / F1, unchanged from engine 0.9.0; fresh 0.744 / 0.758 / 0.729).
The baseline is engine 0.9.0 on the AI-reviewed labels (macro F1 0.800).

- The diagnosis and every rule were made on the tuning pages, reading only their labels and name
  verdicts (README, "Engine 0.10 results"). The fresh set's error lists printed by look 1 were read
  afterwards, for the README's account of why its precision lags; nothing changed after it.
- Task 19's look 2 reverted two rules much like two of these (inline code, and unpainted headings,
  read as typography) because removing unlabelled predicted nodes lowers B-cubed recall over the
  union of nodes. This time the fresh set's F1 rose (0.728 → 0.729) and the held-out set did not
  move; the one page that fell is docs-python (F1 −0.010), from that same effect: 17 unlabelled
  inline-code nodes the engine no longer predicts each counted as a recalled singleton, while every
  labelled component's recall is unchanged.
- After look 1 the self-review moved the landmark-class naming into a rule of its own
  (`landmarkClass`), so that the token naming the landmark's kind is the one used. The engine's
  names, bands, rules and instances were compared on all 24 pages before and after, with no
  labels or scores read: identical, so no look was spent on it.
- Two looks are left for this task, unused. The baseline was then re-recorded at engine 0.10.0
  with the user's go-ahead (`pnpm atlas eval --update-baseline`): a re-measure, its scores identical
  to look 1.

Task 26 (2026-12-13) looked twice, each look one plain `pnpm atlas eval` on all 24 pages, so each
was a look at both the held-out and the fresh held-out set. The baseline is engine 0.10.0 on the
AI-reviewed labels (macro F1 0.801). Labels, review plans, verdicts and splits were not touched.

- Look 1 is the "before" for the new corrections estimate: engine 0.10.0 unchanged, run after the
  engine rules were tuned on the 14 tuning pages and set aside, so it read nothing new about them.
  Held-out 0.792 / 0.783 / 0.782 macro P / R / F1, corrections median 23 (mean 21.5); fresh
  0.744 / 0.758 / 0.729, median 18.5 (mean 18.8). The scores are identical to task 23's look 1.
- Look 2 is the finished engine 0.11.0, for the report: held-out 0.792 / 0.784 / 0.782, median 23
  (mean 21.7); fresh 0.741 / 0.759 / 0.728, median 19 (mean 19.3); "accepted (reviewed)" on the
  held-out set still 60%. The worst page is docs-react (F1 −0.007). Nothing changed after it.
- After look 2 the self-review only restructured code: the corrections estimate's merge-and-rename
  step became a function of its own, the structure bucket's key joins paths by a line break
  instead of a space (path labels hold no spaces, so no key changed), and a permalink test was
  added. The tuning pages' output was identical before and after, so no look was spent on it.
- One look is left for this task, unused. The diagnosis and every rule used only the tuning pages'
  labels and verdicts (README, "Engine 0.11 results").

Task 27 (2026-12-14) looked three times, each look one plain `pnpm atlas eval` run over all 24
pages (or, for look 3, one script run of both engines' predictions on them). Each look was
therefore a look at both the held-out and the fresh held-out set. The baseline is engine 0.10.0
on the AI-reviewed labels (macro F1 0.801). Labels, review plans, verdicts and splits were not
touched.

- **Look 1.** Engine 0.11.0, run after the metric was aligned with this convention and before any
  product change. The new rules (README, "Aligned with the written convention") were written from
  this file and `docs/ai-review-pass.md` before any number was read. Corrections median / mean per
  page:
  - held-out: 23 / 21.7 under task 26's rules, 22.5 / 21.5 under the convention, 16 / 18.2 on the
    default view;
  - fresh: 19 / 19.3, 19 / 19.3 and 16.5 / 16.5.

  The scores are identical to task 26's look 2.

- **Look 2.** The finished engine 0.12.0 and default view, for the report:
  - held-out 0.791 / 0.798 / 0.789 macro P / R / F1, corrections 16 / 18.0 on the default view;
  - fresh 0.752 / 0.769 / 0.740, corrections 15.5 / 15.5;
  - "accepted (reviewed)" on the held-out set still 60%;
  - worst page against the baseline: saas-linear (tuning, F1 −0.013); docs-react −0.007 on the
    fresh set.

  Nothing changed after it.

- **Look 3.** Reporting only: the corrections by kind under every rule set, for both engines.
  Engine 0.11.0 was a copy from `main`, run in the same script. It used the predictions looks 1
  and 2 had already read, and nothing changed after it.
- **Diagnosis.** It read only the tuning pages' labels and verdicts:
  - hides by kind, band and instances;
  - merges as groups with the same root and class names, sibling or not, at component and atom
    level.

  A breakdown recomputed on the tuning pages for the README after look 2 changed no rule.

- **Baseline.** With the user's go-ahead it was re-recorded at engine 0.12.0 (`pnpm atlas eval
--update-baseline`, macro F1 0.812). This was a re-measure: its scores are identical to look 2's.
- **Suspected label errors:** none logged. The unjudged single instances on the tuning pages
  include two NPR ad sidebars, which the convention leaves out. They stay unjudged, since the
  eval cannot tell an ad from the structure, and the README names them.

Task 28 (2026-12-14) looked once: one plain `pnpm atlas eval` over all 24 pages after all tuning
on the 14 tuning pages, so it was the held-out set's and the fresh held-out set's look 1 for this
task. The baseline is engine 0.12.0 on the AI-reviewed labels (macro F1 0.812). Labels, review
plans, verdicts and splits were not touched.

- **Diagnosis.** It read only the tuning pages' labels and verdicts:
  - every missed labelled component, followed through the pipeline (candidate rules, atoms,
    clusters, frames, parts, `minConfidence`) to where its instances drop out;
  - every rename of a labelled component, against the words of the component's own markup
    (classes, ARIA, agreed text, test ids, role, and its children's and frames' classes) and
    against the answer of every naming rule.
- **Look 1.** The finished engine 0.13.0:
  - held-out 0.791 / 0.798 / 0.789 macro P / R / F1 (identical to task 27's look 2), corrections
    16 / 17.8 on the default view, "accepted (reviewed)" 60%;
  - fresh 0.750 / 0.773 / 0.743, corrections 15.5 / 17.0 (dash-tabler 17 → 23, from components
    it no longer misses), "accepted (reviewed)" 62%;
  - worst page against the baseline: shop-gymshark (tuning, F1 −0.001); no held-out or fresh
    page moved by 0.001 or more but dash-tabler (+0.010).

  The "before" columns of the README for those two sets are task 27's look 2, already on record:
  no run of engine 0.12.0 on them was made. Nothing changed after the look but comments and docs.

- **Baseline.** With the user's go-ahead it was re-recorded at engine 0.13.0 (`pnpm atlas eval
--update-baseline`, macro F1 0.816). This was a re-measure: its scores are identical to look 1's.
- **Two looks are left for this task, unused.**
- **Suspected label errors:** none logged. Three missed components on the tuning pages (stripe's
  case-study card, NPR's newscast and "more" links) are labelled on a link that is the same box
  as its `li`. The convention allows either node, and the engine reports the `li`, as the labels
  do 85 times in 93; the eval counts the two nodes apart. That is a question for the eval, not a
  label error, and was not fitted.
