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

## Reviewing the draft labels

The 10 files in the eval corpus (`fixtures/eval-corpus.json`) are drafts. They were written from
DOM selectors chosen while reading each screenshot, and every component's `notes` gives its
selector. To review them:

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
(docs-python, saas-linear, saas-nuxt). After reviewing, run `pnpm atlas eval`: relabelled pages show
as `relabelled`. Then run `pnpm atlas eval --update-baseline` to accept their new scores.

## Held-out pages

`fixtures/eval-corpus.json` marks 3 pages `held-out` (shop-scrapeme-woo, docs-vue, dash-shadcn).
Look at the tuning set only while tuning thresholds. Check the held-out scores afterwards: a gain
on tuning pages that does not show on held-out pages is overfitting.
