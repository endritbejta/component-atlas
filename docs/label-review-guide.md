# Label review guide (task 11 pages)

A per-page guide to the 10 draft label files added by task 11, to make the review in `pnpm label`
fast. For each page: what is labelled, what was a judgement call, and where to look first. The
general rules are in `docs/labelling.md`; each component's `notes` in the tool gives the selector it
came from, which `pnpm atlas select <fixture-dir> '<selector>'` re-runs.

The drafts were written from each page's screenshot and DOM only: selectors resolved against the
frozen snapshot, never engine output. Keep the atom overlay (`A`) off until a page is reviewed.

Held out from tuning: shop-allbirds, saas-tailwindcss, news-techcrunch (plus task 4's
shop-scrapeme-woo, docs-vue, dash-shadcn).

## Calls that recur across pages

- **One site class, several layouts.** news-techcrunch (`loop-card`) and news-npr (`c-promo-card`)
  render every story with one class and layout modifiers. The drafts split them by layout, as the
  BBC draft split its cards. This is the single most consequential call for precision. If you think
  a designer would ask for one `StoryCard` with variants, merge them.
- **Product mock-ups** (saas-stripe bento cards, saas-tailwindcss feature demos) are labelled only
  where units clearly repeat, as in task 4's saas-linear.
- **Ads, cookie banners and region pop-ups** are left out everywhere. One-off promo boxes are left
  out unless they are clearly a component.
- **Inner scroll containers** (docs sidebars, the MUI dashboard's main area) are labelled down to
  their last item, although the screenshot shows only the first part.

## E-commerce

### shop-allbirds (held out): 20 components, 262 instances

Labelled: header, nav links, icon buttons, breadcrumb and items, collection hero, filter button,
Men/Women segmented control, sort select, 34 product cards, badges, Quick add buttons, 109 colour
swatches, FAQ accordion items, value-prop cards, footer, footer, social and legal links.

- **Check first:** the colour swatches (label vs its wrapper `div`), and whether the Men/Women
  switch and the Filter button deserve labels at all.
- The shipping-country modal is open in the capture and is not labelled; the cart drawer and mega
  menus are closed and not labelled. The "+N" more-colours links are left out.
- Legal links are pinned by id (node ids 1277…1921 jump because hidden subtrees sit between them).

### shop-gymshark: 20 components, 1,064 instances

Labelled: announcement bar, header, nav items, search field, header icon buttons, 5 category tiles,
11 filter groups, 5 sort radios, all 120 product cards with every tag, wishlist button, 450 swatches,
68 "+N" links and 115 ratings; pagination block; footer columns, links, payment icons, legal links.

- **Check first:** whether "+N" (MoreSwatchesLink) and the rating are components or card parts, and
  whether the label for Pagination (one block, node 5780) is right. Its page numbers are visually
  hidden and are not labelled.
- The USP bar is a vertical carousel whose 11 slides are stacked and clipped; the bar is labelled,
  not its slides (one slide sits above the page, which `check-labels` rejects).
- Everything is exhaustive: no product was sampled.

## SaaS

### saas-stripe: 23 components, 233 instances

Labelled from Stripe's own class names: announcement bar, header, nav items, buttons, icon buttons,
36 logo-carousel items, 6 bento cards, payment-method rows inside the checkout mock-up, stat tabs,
section headers, customer stories, feature details, arrow links, case-study cards, program cards,
testimonial cards, customer logo tabs, stats, book buttons, footer CTA cards, footer groups and 85
footer links.

- **Check first:** Button vs IconButton (pinned by id: text buttons vs 40 × 40 icon ones), and the
  mock-up depth (only the 5 payment-method rows are labelled inside the bento graphics).
- The logo carousel renders its logos twice for its loop; all 36 rendered items are labelled.
- Below 10,000 px (events carousel, book of the week, footer) is labelled from classes only.

### saas-tailwindcss (held out): 14 components, 104 instances

Utility classes only, so many components are pinned by node id or structure (see each note):
header, nav links, GitHub link, search buttons, pill buttons, 5 code windows, 33 sponsor logos, 12
feature cards, people rows and easing rows inside two demos, editor tabs, 15 showcase tiles, footer
and footer links.

- **Check first:** the feature cards' demos. Only the people rows (Logical properties) and easing
  rows (Transitions) are labelled; the colour swatches, filter images, property tiles and stat bars
  are not.
- The showcase tiles render blank in the screenshot (images not loaded) and come from the DOM.
- Section eyebrows, headings and the utility-class captions are treated as typography.

## Docs

### docs-angular: 19 components, 146 instances

Labelled: nav rail and its items, two bottom icon buttons, docs sidebar, 7 sidebar groups, 50
sidebar items, Updated/New badges, page header, the "Want to see some code?" nav card and its 2 link
cards, table of contents and its items, 6 feature sections, 22 feature cards, callout, 5 pill links,
cookie-popup buttons, footer and footer links.

- **Check first:** the sidebar. It is fixed at 900 px, and items further down are drawn from the DOM
  over the blank area of the screenshot. Also check FeatureSection vs FeatureCard nesting.
- The cookie popup itself, the version picker and "Back to the top" are left out.

### docs-svelte: 12 components, 115 instances

Labelled: top nav, nav links, search, social links, icon buttons (font, dark mode, copy), sidebar, 9
sidebar sections, 88 sidebar links (most below the visible part), breadcrumb, on-this-page,
code block and pager.

- **Check first:** whether the two links under the article ("Edit this page", "llms.txt") and the
  JS/TS toggle deserve labels. They are left out.
- A small page: most of the weight is in the 88 sidebar links.

## News

### news-npr: 21 components, 264 instances

Labelled: header, utility links, Donate, nav items, live player and its 3 links, 54 PromoCards
(`presentation-default`), 9 FeaturedPromoCards (`presentation-media-focused`), related links,
eyebrow badges, 36 listen buttons, 36 add-to-playlist buttons, 43 audio tool buttons, 9 short-video
cards, carousel arrows, the Tiny Desk video feature with 10 playlist items, pill links, footer
columns and links.

- **Check first:** PromoCard. It spans image-beside, image-above and text-only cards; consider
  whether the small text-only ones are their own component. Then check the audio controls, which are
  labelled at button level.
- Everything below 10,000 px is labelled from classes. Sponsor messages, the cookie banner, the
  station finder and the section title bars are left out.

### news-techcrunch (held out): 15 components, 135 instances

Labelled: header, nav items, 2 icon buttons, buttons (See More, Register Now, Subscribe…), all 74
loop cards split by layout (8 FeaturedStoryCard, 6 StoryCard, 15 CompactStoryCard, 23 StoryRow,
12 HeadlineItem, 10 VideoItem), 4 newsletter options, 3 collection cards, footer, social and
footer links.

- **Check first:** which `loop-card` modifiers go to which component (each note gives the rule).
  StoryRow includes the narrow Venture rows as a size variant.
- Dell ad creatives (several are rendered) are left out, as is the Disrupt promo box.

## Dashboards

### dash-mui: 22 components, 145 instances

Labelled: app bar (the MUI docs template frame), buttons, icon buttons, selects, search field, side
menu and its items, avatars, plan card, breadcrumb and items, 3 stat cards, highlighted card, 3
chart cards, 25 chips, 23 sparklines, data grid, 20 rows, 21 checkboxes, 8 tree items, country stats
and progress bars.

- **Check first:** ChartCard (Sessions, Page views and the Users-by-country donut card together) and
  Sparkline, which joins the stat-card sparklines with the grid's Daily Conversions charts.
- The page is one 900 px viewport; the grid rows, tree and country card scroll inside `main` and are
  labelled from the DOM. Left out: cookie card, notification dot, grid column headers, pagination.

### dash-vuestic: 17 components, 58 instances

Labelled: navbar and its items, avatars, badges, sidebar and items, breadcrumb and items, 4 chart
cards, 4 stat cards, 2 table cards, timeline card, select, buttons, the Today/Week/Month toggle,
9 table rows and 7 timeline items.

- **Check first:** the card compositions (ChartCard groups a bar chart, a donut, a line chart and a
  map), and whether the Support/About navbar links are NavbarItems or Buttons.

## Fresh held-out pages (task 15)

Four drafts added by task 15 as the `fresh-held-out` split (`docs/labelling.md`), written the same
way: screenshot and DOM only, before the naming work they measure. Each component's `notes` gives
its selector or node ids.

### saas-supabase: 19 components, 148 instances

Utility classes only, so several components are pinned by node id. Product mock-ups (storage
tiles, realtime cursor, dashboard window, template previews) are illustrations and left out.

- **Check first:** Button (10, including the three header buttons that lack the shared class) and
  the FrameworkTab / Tab split.

### docs-react: 18 components, 103 instances

react.dev Learn. Sandpack code blocks: CodeBlock is the static one, Sandpack the live editor with
its preview; their FileTab and SandpackButton parts are labelled too.

- **Check first:** SidebarItem, labelled on the link (`aside li > a`), the granularity question
  already open for docs-svelte; and whether Sandpack and CodeBlock are one component.

### news-verge: 23 components, 338 instances

The Verge home, captured deep; below 10,000 px it is labelled from the DOM. Every story card shares
`duet--content-cards--content-card`; the draft splits them by layout, as for news-techcrunch:
HeroCard, CompactStoryCard, LeadStoryCard (image-above, including the narrower river cards),
StoryCard (thumbnail right), ShelfStoryCard, RankedStoryItem and QuickPost.

- **Check first:** the card split, above all LeadStoryCard joining two widths; then CommentCount,
  Timestamp and Avatar, labelled as small components.
- Ads, the privacy banner, the Kicker newsletter card and the PMC network bar are left out.

### dash-tabler: 30 components, 250 instances

Tabler admin dashboard, plain Bootstrap. The activity feed scrolls inside its card and is labelled
from the DOM.

- **Check first:** the card families (StatCard, MiniStatCard, ChartCard, TableCard, PromoCard;
  PromoCard joins two different-looking cards) and TableRow, which joins the five tables' rows.

## Pieces added by task 17 (labelling convention)

Task 17 applied the user's convention (`docs/labelling.md`, "Pieces inside a component") to all
24 drafts, additively: no existing component changed, which `pnpm atlas check-labels --against
main` checks. Every new component's notes start with its selector and "Task 17:". 12 pages
already followed the convention and are unchanged.

| Page            | Added (instances)                                                                     | Check first                                                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| dash-adminlte   | MoreInfoLink (4), Checkbox (6), Input (2), CalendarWeekRow (6), CalendarNavButton (2) | Whether the calendar's week rows and arrows are worth labels. The knob inputs (`input.knob`) show a value and are left out, as are the drag handles (icons).        |
| dash-tabler     | StatusDot (13), TableHeaderRow (4)                                                    | StatusDot joins the table-row dots, the activity unread dots and the header notification dot.                                                                       |
| dash-vuestic    | TableHeaderRow (2)                                                                    |                                                                                                                                                                     |
| docs-python     | TableRow (7), TableHeaderRow (2), SearchInput (2), SearchButton (2)                   | The built-in index table's single tall row is layout and left out; its header row is labelled.                                                                      |
| news-bbc        | CategoryTag (17)                                                                      |                                                                                                                                                                     |
| news-npr        | ToggleCaptionButton (31), PlayVideoButton (9)                                         |                                                                                                                                                                     |
| news-techcrunch | CategoryTag (52)                                                                      | The plain "In Brief" label joins the linked category tags as a variant.                                                                                             |
| news-verge      | GalleryArrow (2)                                                                      | Below 10,000 px, from the DOM.                                                                                                                                      |
| saas-linear     | LabelChip (17), ModelTag (3), IconButton (21)                                         | IconButton joins ghost, round and tiny column buttons of the drawn app as size variants. Rows and chips under the code window (y ≈ 6,700) are covered and left out. |
| saas-nuxt       | Badge (2), BundlerToggle (3)                                                          | Badge pairs the version badge and the "Nuxt 4.7 is out" pill, both green outlined.                                                                                  |
| saas-stripe     | ExpressPayButton (2), Radio (5), RiskBadge (2)                                        | All inside the drawn checkout and Radar graphics.                                                                                                                   |
| shop-gymshark   | PageLink (4)                                                                          | See the table below: the draft's Pagination note calls the page numbers hidden.                                                                                     |

## Suspected label errors found while tuning

Found by task 12 while tuning the engine on the 14 tuning pages (engine 0.4.0). None of these
labels was changed: they are questions for the review, with what looks wrong and why.

| Page        | Component             | What looks wrong                                                                                                                                                                                                                                          | Why it matters                                                                                                                                                                                               |
| ----------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| docs-svelte | SidebarLink (88)      | Labelled on the `a`. Every other page labels a list-item row on its `li` (shop-books-toscrape CategoryNavItem, news-bbc FooterNavLink, dash-adminlte SidebarNavItem, docs-angular SidebarItem); here the `li` is the same row with 4 px of right padding. | The engine reports the `li`, as on the other pages, so the page loses about 0.40 precision on one granularity call. Label the `li`, or relabel the other pages on their links, so the corpus says one thing. |
| news-npr    | PillLink, RelatedLink | Labelled on the link inside an `li` (PillLink) or `article` (RelatedLink) that has the same box: the same granularity question as docs-svelte.                                                                                                            | `docs/labelling.md` says a wrapper and its only child of the same size are one box; it does not say which element to label. Settle it once in `docs/labelling.md`.                                           |

### Found by task 15 (text-evidence naming, engine 0.5.0)

Name questions, not grouping ones: each is a matched component whose engine name reads well but is
not among the label's accepted names. None was fitted; the labels are unchanged.

| Page        | Component                  | What looks wrong                                                                                                                                           | Why it matters                                                                                                |
| ----------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| saas-linear | ArrowLink (`Learn more →`) | The engine calls it LearnMoreButton: the link has a painted box, and every other page's links drawn as buttons are Buttons. The label lists LearnMoreLink. | Decide whether a link with a visible box is a link or a button, once, in `docs/labelling.md`.                 |
| news-npr    | AddToPlaylistButton        | The button's visible text is "Playlist"; the engine names it PlaylistButton. The label lists AddToPlaylistButton and QueueButton only.                     | Accepting PlaylistButton, or not, says whether a name may follow the control's own words.                     |
| dash-shadcn | IconButton (row actions)   | The ⋯ button's accessible name is "Open menu"; the engine names it MenuButton, which the label does not list (IconButton, Button).                         | Held out: noticed at the held-out check, not used for tuning. MenuButton is the common name for this control. |
| dash-shadcn | DragHandle                 | The handle's accessible name is "Drag to reorder"; the engine names it DragReorderButton.                                                                  | Held out, as above. DragHandle is the better name; the engine has no vocabulary for handles.                  |
| docs-python | Sidebar (`sphinxsidebar`)  | The sidebar is a `nav` labelled "main", so the engine names it MainNav; the label accepts only Sidebar.                                                    | Sidebar, SideNav and MainNav all describe it; a synonym list would settle it.                                 |

### Found by task 16 (confidence, engine 0.6.0)

High-confidence components that match no label, from the diagnosis of the 140 unmatched High
components on the tuning pages under 0.5.0 (README, "Engine 0.6 results"). Each looks like a
component a designer would name, or a label convention the corpus does not settle. None was
fitted; the labels are unchanged.

| Page                       | Component                                                                 | What looks wrong                                                                                                                                                                                              | Why it matters                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| news-npr, dash-adminlte    | ToggleCaptionButton (31), PlayVideoButton (9), MoreInfoButton (4)         | A control in every card of one kind, unlabelled. `docs/labelling.md` labels a part only "when it is a reusable component elsewhere too", while shop-books-toscrape labels AddToBasketButton inside its cards. | Controls and inputs inside a labelled parent are 26 of the 140; the engine keeps them top-level (plan §6.7). Settle the rule once. |
| dash-adminlte, docs-python | TableRow (rows of the table in a Card, in an ApiEntry)                    | Unlabelled; dash-shadcn (held out) labels its TableRow.                                                                                                                                                       | One rule for table rows inside a card.                                                                                             |
| saas-stripe                | CaseStudyCard                                                             | Labelled on the `a` inside each `li`; the engine reports the `li` (High, 1.00), a slightly larger box.                                                                                                        | The granularity question of docs-svelte SidebarLink again.                                                                         |
| news-npr                   | CookieBanner, Modal                                                       | A consent banner (`region`) and a dialog, each once, unlabelled.                                                                                                                                              | Both are components a designer names; they count against the High match rate only.                                                 |
| saas-linear                | IconButton2, PillButton, Button2, ActionButton, PropertyRow, CommentEntry | Controls and rows of the drawn app UI outside the labelled ProductSection instances.                                                                                                                          | Decide whether UI inside a product illustration is labelled.                                                                       |
| saas-nuxt                  | Badge (3)                                                                 | Painted text badges, unlabelled.                                                                                                                                                                              | Badges are labelled on other pages.                                                                                                |

### Found by task 17 (labelling convention)

Found while applying the convention, from the DOM and screenshots. None of these labels was
changed.

| Page          | Component           | What looks wrong                                                                                                                                                                 | Why it matters                                                                                          |
| ------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| shop-gymshark | Pagination (notes)  | The notes say its page numbers are visually hidden. Four are visible (1, 2, 3 and 17, 55 × 52 px); 13 more are collapsed into 1 px items. Task 17 labelled the four as PageLink. | The note misleads a reviewer; the engine predicts the 13 collapsed links too, as Buttons.               |
| saas-supabase | (mock-ups)          | The draft treats all product mock-ups as illustrations, while saas-linear and saas-stripe label units inside theirs.                                                             | The convention follows each draft's depth (`docs/labelling.md`); one corpus-wide rule would be cleaner. |
| dash-mui      | DataGrid header row | The grid's single column-header row is unlabelled; it is the only header row on the page, so the convention does not ask for it.                                                 | None now; it would join a TableHeaderRow if the page had a second table.                                |

### Found by task 18 (grouping, engine 0.7.0)

Found while diagnosing misses and splits on the tuning pages. None of these labels was changed
or fitted.

| Page          | Component       | What looks wrong                                                                                                                                                                              | Why it matters                                                                                                                      |
| ------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| saas-linear   | IconButton (21) | One label over icon buttons the site itself builds five ways (different classes, sizes and wrappers); the engine reports them in five clusters (8 + 6 + 3 + 2 + 2).                           | Whether a designer counts these as one component or as variants of several is a review call; the engine cannot fit it by rule.      |
| dash-adminlte | Checkbox        | The visible box is drawn by the label's `::before` pseudo-element and the `input` is hidden, so the snapshot holds no box: the instances are a hidden input and an unpainted label with text. | Unreachable for the engine as long as the extractor does not record pseudo-elements; the label is right, the miss is a known limit. |

### Found by task 19 (fresh pages, engine 0.7.0 → 0.8.0)

Found while diagnosing the fresh held-out pages (their look 1) and the High components on the
tuning pages. None of these labels was changed or fitted. The loss figures are each component's
share of its page's B-cubed recall or precision loss under engine 0.7.0.

| Page          | Component                         | What looks wrong                                                                                                                                                                                                                                               | Why it matters                                                                                                                                 |
| ------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| news-verge    | Timestamp (52), CommentCount (86) | Pieces of each card's meta line: an unpainted `span` around a `time`, and an unboxed inline link with a speech-bubble icon and a number. `docs/labelling.md` makes text typography and lists only buttons, badges, chips and links drawn as buttons as pieces. | 0.266 of the page's 0.449 recall loss; none is predicted. Label them as card parts, or add "meta counts and times" to the convention.          |
| news-verge    | Avatar (22)                       | Author photos, one per QuickPost. The engine keeps round images, then folds each into its post as a part, since every post has exactly one.                                                                                                                    | 0.041 of the recall loss. The convention does not say whether an avatar inside a card is a component; dash-mui and dash-vuestic label theirs.  |
| dash-tabler   | Flag (8)                          | A country flag (`span.flag[role=img]`, a CSS background) in an invoice cell: an image inside a cell, which the convention treats as a part, like an icon.                                                                                                      | 0.024 of the recall loss; the engine reads it as a picture (lone media).                                                                       |
| dash-tabler   | TableRow (32)                     | One component over the rows of five tables with different columns; the engine finds one cluster per table (8 + 7 + 6 + 6 + 5).                                                                                                                                 | 0.087 of the recall loss. Whether rows of different tables are one component, as docs-python's are, is a review call.                          |
| saas-supabase | (storage mock-up)                 | 60 icon tiles and their 20 rows in the storage illustration are unlabelled, consistent with this draft's call that mock-ups are illustrations (task 17's entry above).                                                                                         | 0.307 of the page's 0.385 precision loss under 0.7.0. Engine 0.8.0 reads an icon tile as part of its parent, which the convention agrees with. |
| news-bbc      | SectionTitle (5)                  | A plain, unpainted `h2` (`SectionTitleStyled`) is labelled; `docs/labelling.md` says headings are typography.                                                                                                                                                  | The engine never predicts a plain heading, so the label is a recall loss that can only be fitted by breaking the typography rule.              |
