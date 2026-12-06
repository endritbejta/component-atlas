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
  and put the site's names in the synonyms.
- **Compositions of one primitive are labelled by composition.** A stat card and a chart card built
  on the same `Card` are two components, because a designer would ask for them by different names.
- **Parts are not components.** The image, title, price and stock line of a product card belong to
  the card. A part gets its own label only when it is a reusable component elsewhere too, such as
  a button, a rating or a badge.
- **Typography is not a component.** Leave out headings, paragraphs, inline links and inline code.
- **Single instances are welcome but optional.** Label a site header or a breadcrumb if it is
  clearly a component. A single instance never hurts B-cubed, but it helps the component-level
  matching.

## Which node to label

- **The node whose box is the component**: the tightest element that contains all of it and is
  what you would select in DevTools (`article.product_pod`, not the grid cell `li` around it).
- **A wrapper and its only child of the same size are one box.** The eval treats them as one, so
  either is fine, but never label both.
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

## Checking labels

```bash
pnpm atlas check-labels [--page <slug>]
```

Checks every `labels.json` under `fixtures/pages` (in the eval corpus or not) and exits 1 on a
problem. Beyond the schema (unique ids, no node in two components, every index in range) and the
snapshot hash, it flags labelled nodes that are inside a hidden menu or dialog, have an empty box,
lie above or left of the page (`sr-only`, parked slides), or share their box with a labelled
ancestor (a wrapper and its only child labelled twice). A corpus page without labels fails too.
`pnpm test:unit` runs the same check over the committed corpus.

## Reviewing the draft labels

All 20 files in the eval corpus (`fixtures/eval-corpus.json`) are drafts, none reviewed. They were
written from DOM selectors chosen while reading each screenshot, never from engine output, and
every component's `notes` gives its selector. The first 10 came with task 4; the other 10
(shop-allbirds, shop-gymshark, saas-stripe, saas-tailwindcss, docs-angular, docs-svelte, news-npr,
news-techcrunch, dash-mui, dash-vuestic) with task 11, resolved with `pnpm atlas select`.
`docs/label-review-guide.md` lists, per page, what was labelled, what was ambiguous and what to check
first. To review them:

```bash
pnpm label
```

Open the printed URL, then for each page:

1. Read the page notes, then walk the component list (`J`/`K`). Check that each component's boxes
   are what you would call it. Fix boxes by clicking, and use `⇧`-drag for many at once.
2. Look for components the draft missed. Hover anything that repeats: the Inspector shows its node,
   classes and structure. `[` and `]` widen or narrow the box under the pointer.
3. Fix names, synonyms (accepted alternative names for the naming eval) and categories.
4. Enter your name as Reviewer and press `⇧R`. This marks the page reviewed and saves it.

A page takes roughly 10–20 minutes when the draft is close, and up to an hour for the big ones
(docs-python, saas-linear, saas-nuxt, shop-gymshark, news-npr, saas-stripe). After reviewing, run `pnpm atlas eval`: relabelled pages show
as `relabelled`. Then run `pnpm atlas eval --update-baseline` to accept their new scores.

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

| Look | Task | Engine      | Settings                           | macro P / R / F1      | names µ / M | High: names all / matched        |
| ---- | ---- | ----------- | ---------------------------------- | --------------------- | ----------- | -------------------------------- |
| 1    | 15   | 0.4.0       | defaults                           | 0.623 / 0.747 / 0.647 | 49% / 48%   | 23% / 49% (77 High, 48% matched) |
| 2    | 15   | 0.5.0 draft | defaults (`textNameConsensus` 0.8) | 0.623 / 0.747 / 0.647 | 47% / 46%   | 22% / 46%                        |
| 3    | 15   | 0.5.0       | defaults (`textNameConsensus` 0.8) | 0.623 / 0.747 / 0.647 | 51% / 50%   | 25% / 51%                        |
| 1    | 16   | 0.6.0       | defaults (`minConfidence` 0.6)     | 0.660 / 0.715 / 0.645 | 53% / 51%   | 40% / 63% (50 High, 64% matched) |

Task 16's look 1 (2026-12-06) was one run, made after all tuning: engine 0.5.0 (`main`) as the
before, the 0.6.0 working tree with `minConfidence` 0, and the same with the cuts 0.6, 0.65 and
0.7. The cut 0.6, chosen beforehand as the Medium band's floor, became the default afterwards; the
row shows it. Nothing was changed after the look, so 0.6.0 is the looked-at engine.

Look 2 showed the first text-naming draft losing names. Three general causes were fixed before
look 3, each checked on the tuning pages first: a landmark is titled by its heading only when it
has one (a docs sidebar's first section title is not its name), a label with a number inside
("Last 7 days") shows a value and names nothing, and an "announcement" region is an
AnnouncementBar (a tuning page has one too). Look 3 is therefore not fully independent of look 2;
no fix reads a site's own strings.
