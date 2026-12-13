# Label review guide

The 24 pages' labels were written as drafts from each page's screenshot and DOM, never from engine
output. Plan §10's gates are measured against them, so a label's mistake moves the score as much
as an engine's. This guide is the workflow that turns drafts into reviewed labels, and the
engine's unmatched High names into verdicts, in `pnpm label`.

**All 24 pages carry an AI review, not a person's.** In task 21 (2026-12-12), at the user's
request, an AI pass ("Claude (AI pass)", `reviewerKind: "ai"`) worked every page through this
workflow: each item decided with a note, every component checked, the labels marked reviewed, and
a verdict on every unmatched High name of engine 0.8.0. [`docs/ai-review-pass.md`](ai-review-pass.md)
reports it. No person has reviewed a page yet; [Re-reviewing an AI pass](#re-reviewing-an-ai-pass)
says how to.

The rules for what a label is are in `docs/labelling.md`. This guide says how to review them, in
what order, and how long it takes.

## What the review produces

Per page, beside `labels.json` in `fixtures/pages/<slug>/`:

| File                 | Written when                      | Holds                                                                                                              |
| -------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `labels.json`        | you edit a label                  | the labels; `status: "reviewed"` only after you press ⇧R                                                           |
| `review.json`        | your first change on the page     | the draft as it was when the review started (frozen), your decision on each item, and the components you confirmed |
| `name-verdicts.json` | you give the page's first verdict | one verdict per unmatched High component, keyed to the engine version and the component's id and instances         |

The tool changes these files only on your keys and clicks. Nothing is marked reviewed, and no
verdict is given, unless you do it. Every change goes through the same validation as
`pnpm atlas check-labels` and `pnpm atlas add-component`: a change that would leave a hidden,
empty, off-page or duplicate box, or a node in two components, is refused with the reason.

`pnpm atlas eval` reads all three. With no reviewed page and no verdict its output is exactly as
before; once there is one, it adds two tables (see [Effect on the eval](#effect-on-the-eval)).

## Running it

```bash
pnpm label
```

Open the URL it prints. Type your name in the **Reviewer** field once (it is remembered). The
page list shows each page's progress and a suggested order; `J`/`K` move, `Enter` opens a page.
`?` shows every key on every screen.

The review is resumable: every change saves itself about half a second later (the toolbar says
_saved_), and reopening a page puts you on its first open entry. ⌘Z and ⇧⌘Z undo and redo
anything in the session, the save included.

## Step 1: the labels

The left column is the page's **queue**: first the suspected errors listed at the end of this
guide (items, most score impact first), then every labelled component, biggest first. The
screenshot outlines the current entry's instances in blue, and for an item also the nodes its
selector names and the draft instances of components it names that you have since removed.
The right column shows the entry, its instances with their DOM (tag, classes, text), and the
inspector for the node under the pointer.

For each entry, decide and press `Enter`:

- **The label is right.** `Enter` confirms the component (or settles the item as _kept_) and moves
  to the next open entry.
- **The name is wrong.** `R` renames it; `Y` edits the accepted synonyms. A name the engine might
  fairly use belongs in synonyms: the name rate counts any of them.
- **The category is wrong.** `C` / `⇧C`.
- **Two components are one.** `M` merges the current one into another you pick by typing.
- **One component is two.** Step through the instances with `←`/`→`, pick the ones that differ
  with `X` (they turn green), then `S` and name the new component.
- **An instance is wrong or missing.** Click a box to add it to the component or take it out;
  `⇧`-drag adds every box in an area that looks like the last one clicked.
- **A component is missing.** `N` adds one, from a selector (`pnpm atlas select` syntax, as in
  `add-component`) or empty, to fill by clicking.
- **It is not a component.** `Del`.

An item names one or more components; `1`–`9` pick which one the edit keys act on. When you settle
an item after editing, it is recorded as _changed_, otherwise as _kept_; `E` adds a note saying
why. `O` reopens a settled entry.

When the queue is done, `⇧R` marks the page reviewed under your name. (It asks first if entries
are still open.) Any later label edit puts the page back to draft, as in the editor.

## Step 2: the names

Only on a reviewed page: `V` opens the name verdicts. This is the first time the review shows
engine output, so the labels stay independent of the engine.

The list holds the engine's High-confidence components that match no label, exactly as
`pnpm atlas eval` matches them. Each shows its engine name, the evidence behind the name (rule,
strength, the text or attribute it read), its structure and score, with its instances outlined in
orange. For each, press:

| Key | Verdict                                                                                     |
| --- | ------------------------------------------------------------------------------------------- |
| `1` | A real component, and the name is one you would accept                                      |
| `2` | A real component with the wrong name: type the right one                                    |
| `3` | Not a component (a layout wrapper, a fragment, two things merged)                           |
| `L` | A real component the labels missed: adds it to the labels with these instances, in one step |
| `0` | Clear the verdict                                                                           |

A component you add with `L` goes through the add-component checks and keeps the page reviewed;
it then counts as a matched label, judged by its label names.

A verdict holds while the engine reports the same component: the same id and the same instances.
If a later engine changes either, or gives it a name you never judged, the verdict is flagged
_stale_ and the component counts as unreviewed until you judge it again. Verdicts on components a
new engine no longer reports are kept and listed, but count for nothing.

## Suggested order and time

The page list sorts pages: pages you have started first, then the pages with the most suspected
errors (they move the scores most), smaller pages first among equals; reviewed pages with names
left come after; finished pages last.

The tool's planning figures are 1.5 minutes per item (read the question, look, decide), half a
minute per component (check the outlines and the name), and 0.3 minutes per name verdict. They
are estimates, not measurements: the first pages will be slower, and a page whose drafts hold up
faster. With today's queue (50 items, 432 components, 98 unmatched High components under engine
0.8.0):

| Pages                                                                                  | Per page   | Together       |
| -------------------------------------------------------------------------------------- | ---------- | -------------- |
| news-hn, shop-books-toscrape, shop-scrapeme-woo, docs-vue                              | 4–8 min    | 24 min         |
| the 13 middle pages                                                                    | 9–16 min   | 2 h 40 min     |
| dash-tabler, news-npr, saas-stripe, news-verge, dash-adminlte, shop-gymshark, dash-mui | 17–23 min  | 2 h 20 min     |
| **All 24 pages**                                                                       | **13 min** | **about 5½ h** |

Plan on three or four sittings. Start with news-hn to learn the keys on a small page, then follow
the page list. The fresh held-out pages (saas-supabase, docs-react, news-verge, dash-tabler) are
worth doing early: plan §10's held-out gate is measured on them.

## Effect on the eval

`pnpm atlas eval` keeps every draft-based number it printed before. Once a page is reviewed or has
a verdict, it adds:

- **High names, reviewed.** Plan §10's name rate the way the plan states it: High components named
  as a reviewer accepts, out of all High components. On a reviewed page, a matched High component
  is judged by its label's names and an unmatched one by its verdict. High components on draft
  pages, and unmatched ones without a current verdict, are counted as _unreviewed_, not as
  failures. Each group shows its reviewed and unreviewed counts, the accepted rate among the
  reviewed, and the accepted rate over all High (a floor until everything is reviewed). The
  `reviewed labels (human)` and `reviewed labels (AI pass)` groups are the reviewed-only views,
  one per kind of reviewer: an AI pass is never pooled with a person's review, in this table or
  any other, and the per-page `labels` column says `AI review` for it.
- **Review effect.** For each reviewed page, its scores against the frozen draft beside its scores
  against the reviewed labels, and what the review changed (components added, removed, renamed;
  instances moved). This is how much the drafts' mistakes moved the numbers.

## Re-reviewing an AI pass

A person's review goes over the AI pass in the same tool, and replaces it page by page:

1. Run `pnpm label`, type your name in **Reviewer**, and open a page. Its status reads _reviewed
   by Claude (AI pass) (AI review)_. Its `review.json` already holds the AI pass's decisions and
   checked components, so the queue shows them as done: walk every entry with `J`/`K` anyway,
   and read the page notes' "AI review (Claude (AI pass)) changed the draft" list and
   `fixtures/review-plans/<slug>.json` for the reasons behind each decision.
2. Change what you disagree with. Any label edit turns the page back into a draft; deciding an
   item again replaces the AI's decision.
3. Press ⇧R (the button stays enabled on an AI-reviewed page). The labels are then signed with
   your name and `reviewerKind: "human"`, and the eval moves the page from the AI group to the
   human one.
4. In step 2 (`V`), each name shows the AI's verdict and note (", AI review"). Give your own
   verdict on every name you judge: it replaces the AI's and is recorded as human. A name you do
   not judge again keeps the AI verdict, still marked AI.

`review.json` keeps the draft frozen when the AI pass began, so the eval's **Review effect** table
still compares against the original draft.

## Calls that recur across pages

Settle these once and apply them everywhere; several items below are instances of them. The user
settled the first three in task 21 (`docs/labelling.md` has the rules): layouts a designer names
apart stay apart even under one class; the link carries a link row's label when an unpainted
wrapper is bigger; mock-ups keep the draft's unit kinds plus the convention's pieces. They also
decided that avatars and flags are components and unpainted meta text (times, counts, a text
rating) is not.

- **One site class, several layouts.** news-techcrunch (`loop-card`) and news-npr (`c-promo-card`)
  render every story with one class and layout modifiers. The drafts split them by layout, as the
  BBC draft split its cards. This is the single most consequential call for precision. If a
  designer would ask for one `StoryCard` with variants, merge them.
- **Wrapper or link.** A list item and its only link often have the same box (docs-svelte's
  SidebarLink, news-npr's PillLink and RelatedLink). `docs/labelling.md` says they are one box,
  not which element to label. Decide, and write it into `docs/labelling.md`.
- **Product mock-ups** (saas-stripe bento cards, saas-tailwindcss feature demos, saas-supabase's
  storage tiles) are labelled only where units clearly repeat.
- **Ads, cookie banners and region pop-ups** are left out everywhere. One-off promo boxes are left
  out unless they are clearly a component.
- **Inner scroll containers** (docs sidebars, the MUI dashboard's main area) are labelled down to
  their last item, although the screenshot shows only the first part.
- **Pieces inside a component** follow the convention task 17 applied to all 24 drafts. Each piece
  it added has notes starting with its selector and "Task 17:".

## The queue's items

These are the suspected label errors and "check first" questions logged while the drafts were
written (task 11) and while the engine was tuned (tasks 12 and 15–19). The source of truth is
`fixtures/review-items.json`; the list below is rendered from it, and
`pnpm atlas review-items` fails when the two differ or when an item names a page, component or
selector that does not exist. To add an item, add it to the file and run
`pnpm atlas review-items --write`.

An item's impact, where a task measured one, is the share of its page's B-cubed precision or
recall it accounts for: 0.40 is forty points. Items with an impact come first in the queue.
Some items cite engine findings; they are questions about the labels, and none was fitted.

<!-- review-items:start (generated by `pnpm atlas review-items --write`) -->
<!-- prettier-ignore-start -->

### docs-svelte

- **SidebarLink is labelled on the `a`. Every other page labels a list-item row on its `li`; here the `li` is the same row with 4 px of right padding. Label the `li` instead?** (granularity, task 12, impact 0.40)
  The page loses about 0.40 precision on this one call. Settle it once, here and in docs/labelling.md, so the corpus says one thing. About: `sidebar-link`.
  Item `docs-svelte-sidebar-link-node`.
- **The two links under the article ("Edit this page", "llms.txt") and the JS/TS toggle are left out. Do they deserve labels?** (scope, task 11 guide)
  A small page: most of its weight is in the 88 sidebar links.
  Item `docs-svelte-left-out`.

### saas-supabase

- **The storage illustration's 60 icon tiles (and their 20 rows) are unlabelled, as this draft treats mock-ups as illustrations. Keep them out?** (coverage, task 19, impact 0.31)
  0.307 of the page's 0.385 precision loss under engine 0.7.0. Engine 0.8.0 reads an icon tile as a part of its parent, which the convention agrees with. About: selector `div.w-\[60px\]`.
  Item `saas-supabase-storage-mockup`.
- **Button (10) includes the three header buttons that lack the shared class. Right? And is the FrameworkTab / Tab split right?** (grouping, task 15 guide)
  Pinned by node id on a utility-class page: the membership is a judgement call. About: `button`, `framework-tab`, `tab`.
  Item `saas-supabase-buttons-tabs`.
- **This draft treats every product mock-up (storage tiles, realtime cursor, dashboard window, template previews) as an illustration, while saas-linear and saas-stripe label units inside theirs. One corpus-wide rule?** (coverage, task 17)
  The convention follows each draft's depth; one rule would be cleaner.
  Item `saas-supabase-mockups-rule`.

### news-verge

- **Timestamp (52) and CommentCount (86) are pieces of each card's meta line: an unpainted `span` around a `time`, and an unboxed link with an icon and a number. The convention makes text typography. Keep them as components, or drop them as card parts?** (coverage, task 19, impact 0.27)
  0.266 of the page's 0.449 recall loss; the engine predicts none. Either label them as parts, or add "meta counts and times" to the convention. About: `timestamp`, `comment-count`.
  Item `news-verge-meta-line`.
- **Avatar labels the author photo of each QuickPost. Is an avatar inside a card a component?** (coverage, task 19, impact 0.04)
  0.041 of the recall loss. The convention does not say; dash-mui and dash-vuestic label theirs. About: `avatar`.
  Item `news-verge-avatar`.
- **Every story card shares one class; the draft splits them by layout into seven components, and LeadStoryCard joins two widths. Right split?** (grouping, task 15 guide)
  The same call as news-techcrunch's loop cards. About: `hero-card`, `compact-story-card`, `lead-story-card`, `story-card`, `shelf-story-card`, `ranked-story-item`, `quick-post`.
  Item `news-verge-card-split`.
- **Ads, the privacy banner, the Kicker newsletter card and the PMC network bar are left out; below 10,000 px (GalleryArrow included) is labelled from the DOM. Agree?** (scope, task 15 guide)
  Confirms what the draft left out on purpose. About: `gallery-arrow`.
  Item `news-verge-left-out`.

### dash-tabler

- **TableRow joins the rows of five tables with different columns. One component, or one per table?** (grouping, task 19, impact 0.09)
  0.087 of the page's recall loss; the engine finds one cluster per table (8 + 7 + 6 + 6 + 5). docs-python joins its tables' rows too. About: `table-row`.
  Item `dash-tabler-table-rows`.
- **Flag is a country flag (a CSS background image) in an invoice cell: an image inside a cell, which the convention treats as a part, like an icon. Keep it?** (coverage, task 19, impact 0.02)
  0.024 of the recall loss; the engine reads it as a lone picture. About: `flag`.
  Item `dash-tabler-flag`.
- **Check the card families. PromoCard joins two different-looking cards: one component or two?** (grouping, task 15 guide)
  Card compositions are labelled by composition (docs/labelling.md); a wrong join is a merge error. About: `stat-card`, `mini-stat-card`, `chart-card`, `table-card`, `promo-card`.
  Item `dash-tabler-card-families`.
- **StatusDot joins the table-row dots, the activity unread dots and the header notification dot. One component?** (grouping, task 17)
  Three placements of one 8 px dot; a designer may name them apart. About: `status-dot`.
  Item `dash-tabler-status-dot`.

### news-npr

- **PillLink and RelatedLink are labelled on the link inside an `li` or `article` with the same box: the docs-svelte question again. Which element carries the label?** (granularity, task 12)
  docs/labelling.md says a wrapper and its only child of the same size are one box, but not which one to label. Settle it once. About: `more-link`, `related-link`.
  Item `news-npr-link-node`.
- **PromoCard (54) spans image-beside, image-above and text-only cards; FeaturedPromoCard is `presentation-media-focused`. Are the small text-only ones their own component? Should the two merge?** (grouping, task 11 guide)
  One site class, several layouts: the call that moves news precision most. About: `promo-card`, `featured-promo-card`.
  Item `news-npr-promo-card`.
- **The audio controls are labelled at button level (listen, add to playlist, tools). Right level?** (granularity, task 11 guide)
  115 instances between them. About: `listen-button`, `queue-button`, `audio-tool`.
  Item `news-npr-audio-controls`.
- **The consent banner (a region holding a dialog, open in the capture) is unlabelled, as cookie banners are everywhere. Keep it out?** (coverage, task 16)
  A designer names it; it counts against the High match rate only. About: selector `div.otFlat`.
  Item `news-npr-cookie-banner`.
- **The button's text is "Playlist"; the label accepts AddToPlaylistButton and QueueButton. Accept PlaylistButton?** (name, task 15)
  Says whether a name may follow the control's own words. About: `queue-button`.
  Item `news-npr-playlist-name`.
- **Everything below 10,000 px is labelled from classes. Sponsor messages, the station finder and the section title bars are left out. Agree?** (scope, task 11 guide)
  Confirms what the draft left out on purpose.
  Item `news-npr-left-out`.

### saas-stripe

- **CaseStudyCard is labelled on the `a` inside each `li`; the `li` is a slightly larger box. Which is the card?** (granularity, task 16)
  The docs-svelte granularity question again; the engine reports the `li`. About: `case-study-card`.
  Item `saas-stripe-case-study-card-node`.
- **Button vs IconButton are pinned by id (text buttons vs 40 × 40 icon ones). Right split? Only the 5 payment-method rows are labelled inside the bento graphics: right depth?** (grouping, task 11 guide)
  Mock-up depth decides how many drawn-app units count; see the corpus-wide mock-up item on saas-supabase. About: `button`, `icon-button`, `payment-method-item`.
  Item `saas-stripe-buttons-mockup`.
- **The logo carousel renders its logos twice; all 36 rendered items are labelled. Everything below 10,000 px is labelled from classes only. Check those.** (scope, task 11 guide)
  Labels from classes alone are the likeliest to be wrong. About: `logo-item`.
  Item `saas-stripe-below-cut`.

### saas-linear

- **IconButton (21) joins icon buttons the site builds five ways (classes, sizes, wrappers). One component with size variants, or several?** (grouping, task 18)
  The engine reports five clusters (8 + 6 + 3 + 2 + 2); only a reviewer can say which a designer means. About: `icon-button`.
  Item `saas-linear-icon-buttons`.
- **Controls and rows of the drawn app UI outside the labelled ProductSection instances are unlabelled; rows and chips under the code window (y ≈ 6,700) are covered and left out. Decide how far UI inside a product illustration is labelled.** (coverage, task 16 and 17)
  The corpus-wide mock-up question (saas-stripe labels inside, saas-supabase does not). About: `product-section`, `label-chip`, `model-tag`.
  Item `saas-linear-drawn-app`.
- **The "Learn more →" link has a painted box; links drawn as buttons are Buttons elsewhere. The label accepts LearnMoreLink: should it accept LearnMoreButton?** (name, task 15)
  Decide once whether a link with a visible box is a link or a button. About: `learn-more-link`.
  Item `saas-linear-learn-more-name`.

### news-techcrunch

- **Every story is one `loop-card` class with layout modifiers; the draft splits them by layout into six components (each note gives the rule; StoryRow includes the narrow Venture rows). Right split, or one StoryCard with variants?** (grouping, task 11 guide)
  The single most consequential call for precision on the news pages (news-npr, news-verge and news-bbc make the same call). About: `featured-story-card`, `story-card`, `compact-story-card`, `story-row`, `headline-item`, `video-item`.
  Item `news-techcrunch-loop-cards`.
- **The plain "In Brief" label joins the linked category tags as a variant. Right?** (grouping, task 17)
  52 tags: a wrong join is a large merge. About: `category-tag`.
  Item `news-techcrunch-category-tag`.
- **The Dell ad creatives (several rendered) and the Disrupt promo box are left out. Agree?** (scope, task 11 guide)
  Ads are left out everywhere; a one-off promo box only unless it is clearly a component.
  Item `news-techcrunch-left-out`.

### dash-mui

- **ChartCard joins Sessions, Page views and the Users-by-country donut card; Sparkline joins the stat cards' sparklines with the grid's Daily Conversions charts. Both right?** (grouping, task 11 guide)
  Two joins of different-looking units: if a designer would name them apart, they are merge errors. About: `chart-card`, `sparkline`.
  Item `dash-mui-chart-card-sparkline`.
- **The grid's single column-header row is unlabelled: the only header row on the page, so the convention does not ask for it. Leave it out?** (coverage, task 17)
  None now; it would join a TableHeaderRow if the page had a second table. About: selector `div.MuiDataGrid-columnHeaders`.
  Item `dash-mui-grid-header-row`.
- **The page is one 900 px viewport; the grid rows, tree and country card scroll inside `main` and are labelled from the DOM. Left out: the cookie card, the notification dot and the pagination. Agree?** (scope, task 11 guide)
  Labels drawn from the DOM below the visible part are the likeliest to be wrong. About: `table-row`, `tree-item`.
  Item `dash-mui-left-out`.

### dash-vuestic

- **ChartCard groups a bar chart, a donut, a line chart and a map card. One component? And are the Support/About navbar links NavbarItems or Buttons?** (grouping, task 11 guide)
  Compositions of one primitive are labelled by composition; the navbar call decides two components' membership. About: `chart-card`, `navbar-item`, `button`.
  Item `dash-vuestic-card-compositions`.

### docs-angular

- **The sidebar is fixed at 900 px; items further down are drawn from the DOM over the blank area. Check SidebarItem there, and FeatureSection vs FeatureCard nesting.** (grouping, task 11 guide)
  50 sidebar items weigh heavily in B-cubed; a nesting mistake is a merge or split. About: `sidebar-item`, `feature-section`, `feature-card`.
  Item `docs-angular-sidebar`.
- **The cookie popup itself, the version picker and "Back to the top" are left out (the popup's buttons are labelled). Agree?** (scope, task 11 guide)
  Confirms what the draft left out on purpose.
  Item `docs-angular-left-out`.

### docs-react

- **SidebarItem is labelled on the link (`aside li > a`), the docs-svelte granularity question. And are Sandpack and CodeBlock one component?** (grouping, task 15 guide)
  Granularity and a possible merge on the page's two biggest units. About: `sidebar-item`, `sandpack`, `code-block`.
  Item `docs-react-sidebar-sandpack`.

### saas-tailwindcss

- **Only the people rows (Logical properties) and easing rows (Transitions) are labelled inside the feature demos; swatches, filter images, property tiles and stat bars are not. The showcase tiles are blank in the screenshot (images not loaded) and come from the DOM. Right?** (coverage, task 11 guide)
  Mock-up depth again; utility classes only, so most components are pinned by id or structure. About: `feature-card`, `person-row`, `easing-row`, `showcase-tile`.
  Item `saas-tailwindcss-feature-demos`.

### shop-allbirds

- **Colour swatches: the label or its wrapper `div`? And do the Men/Women switch and the Filter button deserve labels at all?** (granularity, task 11 guide)
  109 swatches: the node choice moves the page's precision. About: `color-swatch`, `segmented-item`, `filter-button`.
  Item `shop-allbirds-swatches-switch`.
- **The shipping-country modal is open in the capture and unlabelled; the cart drawer and mega menus are closed; the "+N" more-colours links are left out. Legal links are pinned by id. Agree?** (scope, task 11 guide)
  Confirms what the draft left out on purpose. About: `legal-link`.
  Item `shop-allbirds-left-out`.

### shop-gymshark

- **Are the "+N" links (MoreSwatchesLink, 68) and the rating (115) components, or product card parts?** (coverage, task 11 guide)
  Hundreds of instances on the corpus' largest page. About: `more-swatches`, `rating`.
  Item `shop-gymshark-swatch-links-rating`.
- **Pagination's notes say its page numbers are visually hidden. Four are visible (1, 2, 3 and 17) and labelled PageLink; 13 more are collapsed into 1 px items. Fix the note? Is Pagination (one block, node 5780) right?** (scope, task 17)
  The note misleads a reviewer; the engine predicts the 13 collapsed links too, as Buttons. About: `pagination`, `page-link`.
  Item `shop-gymshark-pagination`.
- **The USP bar is a vertical carousel of 11 stacked, clipped slides; the bar is labelled, not its slides (one slide sits above the page). Agree?** (scope, task 11 guide)
  Confirms what the draft left out on purpose. About: `announcement-bar`.
  Item `shop-gymshark-usp-bar`.

### saas-nuxt

- **Badge pairs the version badge and the "Nuxt 4.7 is out" pill (both green outlined); task 16 counted three painted badges. Is any badge still missing?** (coverage, task 16 and 17)
  Badges are labelled on other pages. About: `badge`.
  Item `saas-nuxt-badges`.

### news-bbc

- **SectionTitle (5) labels a plain, unpainted `h2`; docs/labelling.md says headings are typography. Remove it?** (coverage, task 19)
  The engine never predicts a plain heading, so the label is a recall loss that can only be fitted by breaking the typography rule. About: `section-title`.
  Item `news-bbc-section-title`.

### dash-adminlte

- **The visible box is drawn by the label's `::before`; the `input` is hidden, so the instances are a hidden input and an unpainted label. Keep the label?** (coverage, task 18)
  The label is right; the miss is the extractor's known limit (no pseudo-elements). About: `checkbox`.
  Item `dash-adminlte-checkbox`.
- **Are the calendar's week rows and arrows worth labels? The knob inputs show a value and drag handles are icons; both are left out.** (coverage, task 17)
  Added by the convention (grids drawn as tables are tables). About: `calendar-week-row`, `calendar-nav-button`.
  Item `dash-adminlte-calendar`.
- **Task 16 found unlabelled rows of the table in a Card; the convention labels table rows inside cards. Are they labelled now?** (coverage, task 16)
  One rule for table rows inside a card (dash-shadcn labels its TableRow).
  Item `dash-adminlte-table-rows`.

### docs-python

- **Table rows inside ApiEntry are labelled now; the built-in index table's single tall row is layout and left out, its header row labelled. Right?** (coverage, task 16 and 17)
  One rule for table rows inside another component. About: `table-row`, `table-header-row`.
  Item `docs-python-tables`.
- **The sidebar is a `nav` labelled "main"; the label accepts only Sidebar. Accept SideNav and MainNav?** (name, task 15)
  All three describe it; a synonym list settles it. About: `sidebar`.
  Item `docs-python-sidebar-name`.

### dash-shadcn

- **The ⋯ row-action button's accessible name is "Open menu"; the label accepts IconButton and Button. Accept MenuButton?** (name, task 15)
  MenuButton is the common name for this control. About: `icon-button`.
  Item `dash-shadcn-row-action-name`.
- **The handle's accessible name is "Drag to reorder". Accept DragReorderButton beside DragHandle?** (name, task 15)
  DragHandle is the better name; decide whether the control's own words are acceptable. About: `drag-handle`.
  Item `dash-shadcn-drag-handle-name`.
<!-- prettier-ignore-end -->
<!-- review-items:end -->
