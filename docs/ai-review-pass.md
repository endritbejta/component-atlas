# AI review pass (task 21)

On 2026-12-12, at the user's request, an AI pass reviewed the labels of all 24 eval pages and gave
a verdict on every name the engine (0.8.0) puts on a High-confidence component that matches no
label. **It is an AI review, not a person's.** Every page and verdict it touched says so:
`reviewedBy: "Claude (AI pass)"` with `reviewerKind: "ai"` in `labels.json` and on each verdict in
`name-verdicts.json`, "(AI review)" in the label tool, and `AI review` in the eval's `labels`
column. The eval reports AI-reviewed and human-reviewed pages as separate groups and never pools
them. No page has a human review yet; `docs/label-review-guide.md` ("Re-reviewing an AI pass")
says how a person replaces this one.

## How it was done

- **Through the workflow, not by hand.** Each page's decisions are a plan file,
  `fixtures/review-plans/<slug>.json`, applied by `pnpm label:apply` through the label server's own
  routes (`GET`/`PUT /api/pages/:slug/review`, `POST /add-component`, `GET /names`), so every change
  passed the same validation as the app (`check-labels` rules, frozen draft). No `labels.json`,
  `review.json` or `name-verdicts.json` was edited by hand. The plan files are the record of every
  decision and its reason.
- **Labels first, blind to the engine.** Each page was judged from its screenshot (cropped and
  viewed region by region) and its DOM snapshot (boxes, classes, paint, text), against
  `docs/labelling.md`. Every review item got a decision and a note, every component was checked,
  and the page was marked reviewed. No engine output, golden file or eval error report was read in
  this step; the before-eval was run first and not read until all 24 pages and their verdicts were
  done. No label was changed to match the engine.
- **Then names.** On each reviewed page, every unmatched High component got a verdict: the name
  is acceptable, the component is real but the name is wrong (with the right name), or it is not a
  component. Real components the convention makes components, but the labels lacked, were added
  with the add action. A name counts as acceptable if a front-end developer would accept it in a
  design system: numbered names (`Badge2`), class dumps and generic names (`Card`, `Navigation`)
  for a specific thing were not.
- **Reasons everywhere.** Every item decision and every label edit carries a reason (edits are
  also written into each page's notes, under "AI review (Claude (AI pass)) changed the draft");
  every renamed and not-a-component verdict carries a note.
- **Questions to the user, once.** Four cases needed a convention the user had not set. They were
  asked in one batch before the pages that depended on them were finished; the answers are below
  and in `docs/labelling.md`.

## Convention questions and the user's answers

| #   | Question                                                                                                                                       | Answer                                                                                             | Pages it decided                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Q1  | One site class with layout modifiers (TechCrunch `loop-card`, Verge content cards, NPR `c-promo-card`): one component with variants, or split? | **Keep split by layout**: layouts a designer asks for by different names are different components. | news-techcrunch, news-verge, news-npr (drafts kept)                           |
| Q2  | Small pieces with no box of their own: avatars and flags; unpainted meta text (timestamps, comment counts, a ★ rating).                        | **Avatars and flags are components; meta text is not.**                                            | news-verge, shop-gymshark, dash-adminlte, dash-mui, dash-tabler, dash-vuestic |
| Q4  | An unpainted `li` bigger than the link inside it (footer columns, padded nav items): which node carries the label?                             | **The link (tightest box).**                                                                       | 13 pages; 318 instances moved (below)                                         |
| Q5  | Inside product mock-ups, are other clearly repeated units (Linear chat messages, activity rows; Tailwind property tiles, stat bars) labelled?  | **No: the draft's unit kinds plus the convention's pieces only.**                                  | saas-linear, saas-tailwindcss, saas-stripe                                    |

(Q3, meta text, was folded into Q2 when asked.) Calls the convention already settled were made
without asking, each with its reason in the plan: unpainted headings are typography (news-bbc's
SectionTitle, dash-shadcn's and dash-adminlte's sidebar titles were removed); inline links are
typography (shop-gymshark's "+N" links removed, as allbirds leaves them out); inputs, buttons and
badges inside labelled mock-ups are components (saas-stripe's drawn text fields and Continue
buttons, saas-linear's missed icon buttons added).

## Totals

- **Pages:** 24 of 24 reviewed by the AI pass; 0 by a person.
- **Review items:** 50 decided, 43 kept as drafted and 7 changed, each with a note.
- **Label changes:** 15 components added (4 in the label step, 11 through name verdicts); 7
  removed on 5 pages, all typography or meta text (SectionTitle, sidebar-group-label,
  sidebar-nav-header, MoreSwatchesLink, Rating, Timestamp, CommentCount); 1 set of synonyms
  changed; 13 instances added to existing components; and 318 instances on 13 pages moved from a
  wrapper to the link or button inside it (Q4).
- **Name verdicts:** 106 unmatched High components on 23 pages (news-hn has none): 33 accepted,
  35 renamed, 38 not a component; 11 real components added from them.

## Eval before and after

Both runs are one plain `pnpm atlas eval`, engine 0.8.0 and settings unchanged: **before** on the
draft labels (run before any label changed), **after** on the AI-reviewed labels. Only the labels
differ. Both count as looks at the fresh held-out pages and are logged in `docs/labelling.md`.

### Detection (B-cubed over instances; macro is the mean over pages)

| Group                       | Pages before → after | macro P       | macro R       | macro F1      | macro ARI     | micro P       | micro R       | micro F1      | micro ARI     |
| --------------------------- | -------------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| All pages                   | 24 → 24              | 0.810 → 0.770 | 0.757 → 0.735 | 0.776 → 0.746 | 0.636 → 0.549 | 0.812 → 0.772 | 0.732 → 0.740 | 0.770 → 0.756 | 0.835 → 0.848 |
| Tuning set                  | 14 → 14              | 0.829 → 0.774 | 0.765 → 0.720 | 0.792 → 0.744 | 0.651 → 0.503 | 0.843 → 0.795 | 0.759 → 0.754 | 0.799 → 0.774 | 0.892 → 0.896 |
| Held-out set                | 6 → 6                | 0.795 → 0.785 | 0.778 → 0.766 | 0.781 → 0.771 | 0.676 → 0.664 | 0.771 → 0.756 | 0.738 → 0.723 | 0.754 → 0.739 | 0.531 → 0.514 |
| Fresh held-out set          | 4 → 4                | 0.768 → 0.732 | 0.696 → 0.739 | 0.713 → 0.714 | 0.524 → 0.538 | 0.753 → 0.709 | 0.635 → 0.708 | 0.689 → 0.708 | 0.343 → 0.431 |
| Reviewed labels (AI pass)   | 0 → 24               | – → 0.770     | – → 0.735     | – → 0.746     | – → 0.549     | – → 0.772     | – → 0.740     | – → 0.756     | – → 0.848     |
| Reviewed labels (human)     | 0 → 0                | –             | –             | –             | –             | –             | –             | –             | –             |
| Draft labels only           | 24 → 0               | 0.810 → –     | 0.757 → –     | 0.776 → –     | 0.636 → –     | 0.812 → –     | 0.732 → –     | 0.770 → –     | 0.835 → –     |
| The 20 baseline pages (§10) | 20 → 20              | 0.818 → 0.778 | 0.769 → 0.734 | 0.788 → 0.752 | –             | –             | –             | –             | –             |

The last row is computed from the per-page table (tuning and held-out pages); the eval prints no
such group. The before run predates the split of the `reviewed labels` group into human and AI
rows (it was run on this branch before that change, with no reviewed page, so its one
`reviewed labels` row was empty either way).

### High-confidence components and names

| Group              | High | Matched a label | Names over all High | Names over matched High | §10: accepted (reviewed) | Reviewed / unreviewed |
| ------------------ | ---- | --------------- | ------------------- | ----------------------- | ------------------------ | --------------------- |
| All pages          | 297  | 67% → 68%       | 45% → 44%           | 67% → 64%               | – → **54%**              | 0 / 297 → 297 / 0     |
| Tuning set         | 178  | 67% → 68%       | 47% → 46%           | 71% → 67%               | – → **56%**              | 0 / 178 → 178 / 0     |
| Held-out set       | 65   | 68% → 69%       | 40% → 38%           | 59% → 56%               | – → **46%**              | 0 / 65 → 65 / 0       |
| Fresh held-out set | 54   | 67% → 67%       | 44% → 44%           | 67% → 67%               | – → **56%**              | 0 / 54 → 54 / 0       |
| AI-reviewed        | 297  | – → 68%         | – → 44%             | – → 64%                 | – → 54%                  | – → 297 / 0           |

"§10: accepted (reviewed)" is the eval's "High names, reviewed" table: a High component counts as
named acceptably when it matches a reviewed label whose names accept it, or when its verdict
accepts it. Before the pass nothing was reviewed, so the rate did not exist; after it, every High
component is reviewed (no verdict is stale) and the rate over all High equals the rate over the
reviewed. The all-bands accepted-name rate (`names µ / M`) went 55% / 54% → 52% / 52% (tuning
59% / 59% → 56% / 58%, held-out 44% / 43% → 41% / 40%, fresh 56% / 53% → 55% / 52%).

### What moved the numbers

- **The Q4 decision (label the link) costs the most.** On pages whose only change was moving
  labels from a wrapper to its link, F1 fell: shop-books-toscrape 0.996 → 0.705 (50 category
  links), shop-allbirds 0.713 → 0.681, dash-tabler 0.640 → 0.625; docs-angular (0.815 → 0.695),
  saas-linear, saas-stripe, news-npr, news-bbc and dash-adminlte lost most of their drop the same
  way. The engine predicts the `li` rows; the labels now say the link is the component. This is a
  labelling decision, not an engine change, and it was made before any score was read.
- **Removing typography and meta text helps.** news-verge's recall rose 0.551 → 0.733 when
  Timestamp and CommentCount went (P fell 0.658 → 0.516 as the Q4 move of its footer links and the
  added Badge and RankedList took effect); shop-gymshark's recall rose 0.825 → 0.987 when the +N
  links and the text rating went.
- **Most pages did not move** where the drafts held up: shop-scrapeme-woo, docs-python,
  docs-svelte, docs-react, news-hn, news-techcrunch, dash-vuestic.

### Per page (draft → AI-reviewed, from the eval's "Review effect" table)

| Page                | Split          | Components (+ − ~) | Instances (+ −) | P             | R             | F1            | Names (matched) |
| ------------------- | -------------- | ------------------ | --------------- | ------------- | ------------- | ------------- | --------------- |
| shop-books-toscrape | tuning         | +0 −0 ~0           | +51 −51         | 1.000 → 0.708 | 0.992 → 0.702 | 0.996 → 0.705 | 80% → 100%      |
| shop-scrapeme-woo   | held-out       | +0 −0 ~0           | +0 −0           | 0.945 → 0.945 | 0.887 → 0.887 | 0.915 → 0.915 | 64% → 64%       |
| shop-allbirds       | held-out       | +0 −0 ~0           | +17 −17         | 0.784 → 0.749 | 0.653 → 0.625 | 0.713 → 0.681 | 45% → 40%       |
| shop-gymshark       | tuning         | +1 −2 ~0           | +5 −188         | 0.960 → 0.956 | 0.825 → 0.987 | 0.887 → 0.971 | 58% → 57%       |
| saas-linear         | tuning         | +1 −0 ~0           | +45 −35         | 0.670 → 0.632 | 0.837 → 0.724 | 0.745 → 0.675 | 64% → 57%       |
| saas-nuxt           | tuning         | +1 −0 ~0           | +10 −7          | 0.737 → 0.751 | 0.730 → 0.705 | 0.734 → 0.727 | 55% → 62%       |
| saas-stripe         | tuning         | +2 −0 ~0           | +31 −31         | 0.782 → 0.726 | 0.808 → 0.748 | 0.795 → 0.737 | 53% → 50%       |
| saas-tailwindcss    | held-out       | +1 −0 ~0           | +10 −10         | 0.647 → 0.629 | 0.890 → 0.849 | 0.749 → 0.723 | 22% → 11%       |
| docs-python         | tuning         | +0 −0 ~1           | +0 −0           | 0.668 → 0.668 | 0.458 → 0.458 | 0.543 → 0.543 | 100% → 100%     |
| docs-vue            | held-out       | +1 −0 ~0           | +0 −0           | 0.841 → 0.841 | 0.868 → 0.868 | 0.854 → 0.854 | 44% → 40%       |
| docs-angular        | tuning         | +1 −0 ~0           | +46 −46         | 0.943 → 0.758 | 0.717 → 0.642 | 0.815 → 0.695 | 54% → 46%       |
| docs-svelte         | tuning         | +0 −0 ~0           | +0 −0           | 0.570 → 0.570 | 0.554 → 0.554 | 0.562 → 0.562 | 67% → 67%       |
| news-hn             | tuning         | +0 −0 ~0           | +0 −0           | 1.000 → 1.000 | 0.870 → 0.870 | 0.931 → 0.931 | 0% → 0%         |
| news-bbc            | tuning         | +1 −1 ~0           | +27 −32         | 0.757 → 0.720 | 0.838 → 0.741 | 0.795 → 0.730 | 73% → 64%       |
| news-npr            | tuning         | +1 −0 ~0           | +30 −30         | 0.909 → 0.848 | 0.704 → 0.665 | 0.794 → 0.745 | 59% → 50%       |
| news-techcrunch     | held-out       | +0 −0 ~0           | +0 −0           | 0.696 → 0.696 | 0.631 → 0.631 | 0.662 → 0.662 | 30% → 30%       |
| dash-adminlte       | tuning         | +1 −1 ~0           | +22 −26         | 0.918 → 0.816 | 0.803 → 0.728 | 0.857 → 0.770 | 61% → 56%       |
| dash-shadcn         | held-out       | +0 −1 ~0           | +0 −2           | 0.856 → 0.850 | 0.737 → 0.737 | 0.792 → 0.790 | 50% → 54%       |
| dash-mui            | tuning         | +1 −0 ~0           | +0 −0           | 0.905 → 0.908 | 0.852 → 0.838 | 0.878 → 0.871 | 38% → 38%       |
| dash-vuestic        | tuning         | +0 −0 ~0           | +0 −0           | 0.782 → 0.782 | 0.725 → 0.725 | 0.752 → 0.752 | 63% → 63%       |
| saas-supabase       | fresh-held-out | +1 −0 ~0           | +0 −0           | 0.800 → 0.826 | 0.895 → 0.895 | 0.845 → 0.859 | 50% → 47%       |
| docs-react          | fresh-held-out | +0 −0 ~0           | +0 −0           | 0.699 → 0.699 | 0.848 → 0.848 | 0.766 → 0.766 | 50% → 50%       |
| news-verge          | fresh-held-out | +2 −2 ~0           | +23 −161        | 0.658 → 0.516 | 0.551 → 0.733 | 0.599 → 0.606 | 40% → 30%       |
| dash-tabler         | fresh-held-out | +0 −0 ~0           | +14 −14         | 0.916 → 0.889 | 0.492 → 0.482 | 0.640 → 0.625 | 72% → 81%       |

### Baseline

With the user's go-ahead (2026-12-13), `pnpm atlas eval --update-baseline` re-recorded
`fixtures/eval-baseline.json` on these labels: engine 0.8.0, macro F1 0.746 over the 24 pages. A
later engine change is now compared against the AI-reviewed labels; a human review will change the
labels and need the baseline re-recorded once more.

## What this means for the §10 gates

Measured against the AI-reviewed labels, engine 0.8.0 does not meet the label-based gates: macro
precision 0.778 over the 20 baseline pages (target ≥ 0.80; tuning 0.774, held-out 0.785, fresh
0.732), recall 0.734 (≥ 0.70: met on the 20 pages, held-out 0.766 and fresh 0.739, not on tuning
0.720), and 54% of High components named acceptably (≥ 60%; tuning 56%, held-out 46%, fresh 56%).

These are **not** gate results on reviewed labels in the plan's sense. The plan asks for labels a
person reviewed; these were reviewed by an AI, which can share blind spots with the AI sessions
that wrote the drafts and tuned the engine. Treat them as a second, independent-of-the-engine
reading of the labels that tells a person where to look, not as ground truth. A gate counts as
passed only on human-reviewed pages (the eval's `reviewed labels (human)` group, empty today).

## Open points

- **A human review is still needed** for §10. The plans and page notes give every decision's
  reason, so a person can check the AI pass faster than reviewing from scratch
  (`docs/label-review-guide.md`, "Re-reviewing an AI pass").
- **The Q4 move is the decision most worth a second look** with the numbers in view: it follows
  `docs/labelling.md`'s "tightest element" rule as the user chose, and it is what moves precision
  most (see above). If a person prefers the row (`li`) as the component, the 13 pages' moves can be
  reverted with one plan edit each.
- **Below 10,000 px** (saas-stripe, shop-gymshark, news-npr, news-techcrunch, news-verge, docs-python
  and others) the screenshot is cut off; those labels were checked from the DOM's boxes, classes and
  text only, as the drafts were written.
- **Single instances stay optional.** Verdicts accepted several one-off components without adding
  them (dash-mui's cookie card, news-bbc's Navigation, news-verge's TopNavigation and photo
  Carousel, saas-linear's app Sidebar, shop-books-toscrape's Sidebar), as the convention allows.
- **Mock-up units the user kept out** (Q5) are recorded as real in their verdicts (saas-linear
  ChatMessage and IssueRow, saas-stripe ReceiptRow and the checkout ProductCard) so a later
  convention change can add them.
- **Covered or hidden nodes** the engine still finds (saas-linear's label chips and status badges
  under the code window, dash-adminlte's off-canvas contacts, shop-gymshark's collapsed page links
  and USP slides) got verdicts that say why they stay unlabelled.

## Per page

Pages in the order they were reviewed (the guide's order, news-hn first). For each: the review
items, every label change with its reason, and the name verdicts with their notes (accepted names
without a note are only counted).

### news-hn

No review items. The user and the parent session had already agreed that its 7 components are
right as drafted (StoryRow and StoryMeta apart, VoteButton its own component, NavLink and
FooterLink apart); each was checked against the screenshot and kept.

Label changes: none.

Names: no unmatched High component under engine 0.8.0.

### shop-books-toscrape

No review items.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): BreadcrumbItem (1), CategoryNavItem (50).

Names (1 unmatched High): 1 accepted, 0 renamed, 0 not a component. Accepted as named: Sidebar.

### shop-scrapeme-woo

No review items.

Label changes: none.

Names (3 unmatched High): 2 accepted, 1 renamed, 0 not a component. Accepted as named: Widget, Sidebar.

- NavItem (→ PageNumber): Page numbers of the shop's pagination, not navigation items; labelled as PageNumber.

### docs-vue

No review items.

Label changes: none.

Names (4 unmatched High): 1 accepted, 1 renamed, 2 not a component; added TableOfContents. Accepted as named: Logo.

- Heading (not a component): Article headings (h2): typography.
- DocsearchButtonKey (not a component): The ⌘ K key hints inside the DocSearch button: glyphs and a part of it.
- Navigation (→ TableOfContents): Real: the On this page outline beside the article; Navigation is too generic for it. A single instance, added as docs-angular and docs-svelte label theirs.

### docs-react

Review items:

- `docs-react-sidebar-sandpack` (kept): The link is right here: an expanded sidebar li also holds its sub-list, so the a is the row's box. A static code block and a live playground (file tab, toolbar, editor, preview, Show more) are two components a designer names apart.

Label changes: none.

Names (6 unmatched High): 2 accepted, 0 renamed, 4 not a component. Accepted as named: NavLink, DownloadButton.

- FontDisplay (not a component): Section headings (h2) of the article: typography.
- Input (not a component): The code editor pane of each Sandpack, always one per Sandpack and never apart from it: a part of the Sandpack component.
- Badge (not a component): Inline code in prose and in a diagram caption: typography.
- NavBadge (not a component): The ⌘ K key hints are glyphs inside the search button: a part of it, like inline code.

### saas-supabase

Review items:

- `saas-supabase-storage-mockup` (kept): Kept out. The convention (task 17) has mock-ups follow the depth the page's draft chose, and this draft treats every mock-up as an illustration; the tiles are icons, which are parts in any case.
- `saas-supabase-buttons-tabs` (kept): The three header buttons (GitHub stars, Sign in, Start your project) are the same small outline and solid buttons as the rest, so they belong in Button. The pill tabs and the framework icon tabs look different (pills vs a segmented row of icon cells), so two components.
- `saas-supabase-mockups-rule` (kept): The user settled this in task 17: mock-ups follow each page's draft depth. Nothing on this page asks for an exception; a single corpus-wide rule is the user's call if they want to revisit it.

Label changes: none.

Names (2 unmatched High): 0 accepted, 1 renamed, 1 not a component; added FooterColumn.

- FooterBlock (→ FooterColumn): Real: the footer's link columns (title and list), repeated six times; FooterBlock is a structure name. Added under the convention's reusable-unit rule.
- WillChangeTransForm (not a component): Image layers of a feature card's illustration; the name is a CSS utility class.

### saas-nuxt

Review items:

- `saas-nuxt-badges` (changed): Three were missing: the sponsor tier pills (Diamond, Platinum, Gold) are small outlined badges, grey where the other two are green; colour is a variant, so they join Badge.

Label changes:

- Added 3 instances to **Badge**: The sponsor tier labels (Diamond, Platinum, Gold) are painted outlined pills, the same badge in grey; the convention labels badges wherever they repeat.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): NavItem (7).

Names (2 unmatched High): 1 accepted, 0 renamed, 1 not a component; added Input.

- Button (not a component): The download and star counts on each module card: unpainted icon-and-number meta text, which the user decided in task 21 is part of its card.
- Input (accepted): Real and unlabelled: the hero search field and the footer's email field are text inputs with a painted box; inputs are components wherever they repeat.

### docs-python

Review items:

- `docs-python-tables` (kept): Right as labelled and as the convention says: the index table is one tall layout row with no repeated rows to label, its header row joins the ApiEntry table's header row, and the ApiEntry table's seven body rows are TableRows.
- `docs-python-sidebar-name` (changed): SideNav added: a developer would accept it for a sidebar of links. MainNav is not accepted: this sidebar holds previous/next topic and page links, not the site's main navigation.

Label changes:

- Synonyms of `sidebar` set to SideNav: SideNav names the same thing; MainNav would misdescribe a sidebar of previous/next and page links.

Names (4 unmatched High): 1 accepted, 0 renamed, 3 not a component. Accepted as named: Table.

- Internal (not a component): Inline code links in the built-in index: inline links and inline code are typography.
- Badge (not a component): Inline code literals in admonition text: typography by the convention.
- LargeBlock (not a component): Columns of the built-in index, a table drawn for layout: layout cells, not reusable units.

### docs-angular

Review items:

- `docs-angular-sidebar` (kept): Checked against the DOM below 900 px: 7 top-level groups (header plus item list) and 50 item rows inside them, two-line labels included; no item is a group or vice versa. FeatureSection (illustrated header plus card grid) holds its FeatureCards: a correct nesting, not a merge.
- `docs-angular-left-out` (kept): Agreed: the cookie popup is a one-off overlay, the version picker and Back to the top are single controls. The popup's two buttons are the page's two primary buttons and stay labelled.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): SidebarItem (22), FooterLink (24).

Names (3 unmatched High): 0 accepted, 1 renamed, 2 not a component; added FooterColumn.

- Block (→ FooterColumn): Real: the footer's link columns (title and link list), a unit a designer names and that repeats four times; the convention's reusable-unit rule makes it a component, as on saas-stripe and shop-gymshark.
- NavBadge (not a component): The ⌘ K key hints are glyphs inside the search button, like inline code: typography and a part of the button.
- Navigation (not a component): A row wrapper around the callout's PillLinks; the pills are the components, the row has no design of its own.

### dash-shadcn

Review items:

- `dash-shadcn-row-action-name` (kept): Not accepted. The ⋯ buttons are one kind inside IconButton, which also holds the theme toggle, the copy button and the pagination arrows (icon-only buttons differ in icon only, so they are one component); MenuButton would misname most of it.
- `dash-shadcn-drag-handle-name` (kept): Not accepted. DragHandle (and Handle) is what a developer calls the grip; DragReorderButton only repeats the control's accessible name.

Label changes:

- Removed `sidebar-group-label`: Home and Documents are unpainted sidebar section titles: headings are typography in the convention (the same call as dash-adminlte's nav headers and docs-react's sidebar titles).

Names (2 unmatched High): 1 accepted, 1 renamed, 0 not a component. Accepted as named: Badge.

- Form (→ Input): The form only wraps a visually hidden label and the input, with the input's box: the unit is the inline-edit Input in each row, already labelled.

### saas-stripe

Review items:

- `saas-stripe-case-study-card-node` (kept): In this snapshot the li, div.carousel__inner and a.case-study-card share one box (332 × 552), so they are one box and the a is labelled, as the convention says for a wrapper and its only child of the same size.
- `saas-stripe-buttons-mockup` (changed): The Button / IconButton split is right (icon-only square buttons are one component apart from text buttons, as on dash-shadcn). The mock-up depth was not: the draft labels the drawn checkout's payment rows, so by the convention the drawn text fields and Continue buttons inside the same mock-ups are labelled too.
- `saas-stripe-below-cut` (kept): Checked the class-labelled components below 10,000 px against the DOM boxes: stats, book buttons, CTA feature cards, footer groups and links are each one repeated unit. The marquee's second copy of the logos is rendered and visible as it scrolls, so all 36 items stay.

Label changes:

- Added **TextField** (5 instances): Drawn text fields in the checkout (email) and Radar (cardholder, card number, expiry, CVC) mock-ups: bordered input boxes, the same unit five times; inputs are components inside labelled mock-ups.
- Added **PayButton** (2 instances): The peach Continue buttons in the terminal and checkout mock-ups are one drawn button; they belong to the mock-up's checkout UI, not Stripe's hds-button, so they are not merged into Button.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): NavItem (1), LogoItem (30).

Names (11 unmatched High): 3 accepted, 4 renamed, 4 not a component. Accepted as named: Logo, Button.

- PaymentsGraphicTerminalTransactionDetailsRow (→ ReceiptRow): Real rows of the drawn terminal receipt, but the name is the CSS class. Not labelled: mock-ups keep only the unit kinds the draft chose plus the convention's pieces (the user's task 21 decision).
- ArticleCard (→ CaseStudyCard): The li around each case-study card (one box with it); Stripe names the card case-study-card, and these are customer stories, not articles.
- Logo2 (→ Logo): A numbered name is not a design-system name: these are the same logo carousel items as Logo.
- ProductCard (accepted): Real (the drawn checkout's order items), not labelled: mock-ups keep only the draft's unit kinds plus the convention's pieces (task 21).
- RadarBentoGraphicField (→ FormField): The drawn Radar form's field: a label over a text box. The text box is labelled as TextField; the generated name repeats the class.
- CustomerStoriesCustomerButton (not a component): The trigger row that is the whole header of each CustomerStory accordion item: the convention labels the item once, not its trigger again.
- SectionTitle (not a component): A heading and a paragraph: typography.
- ButtonText (not a component): The text inside the BookButton: a part of the button.
- CustomerStoriesSection (not a component): The carousel section around the CaseStudyCards: page layout, a single section.

### shop-allbirds

Review items:

- `shop-allbirds-swatches-switch` (kept): The swatch label and its wrapper div share one 24 × 24 box, so they are one box and the painted label is right. The Men/Women switch items and the Filter button are clickable controls a designer would name (a segmented control and a filter toggle); they stay.
- `shop-allbirds-left-out` (kept): Agreed. The shipping modal and the chat bubble are single instances (optional by the convention), the cart drawer and mega menus are hidden, and the +N links are plain underlined text. The legal links are a row of their own in the bottom bar, apart from the footer columns, as NavLink and FooterLink are kept apart on news-hn.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): FooterLink (17).

Names (2 unmatched High): 0 accepted, 0 renamed, 2 not a component.

- Button (not a component): An invisible link stretched over each product image (absolute, inset 0): a part of the ProductCard, drawn as nothing.
- Rating (not a component): The row holding a card's colour swatches, not a rating; the swatches inside are labelled.

### shop-gymshark

Review items:

- `shop-gymshark-swatch-links-rating` (changed): The +N links are plain unpainted text links next to the swatches: inline links are typography by the convention, and allbirds' identical +N links are left out, so MoreSwatchesLink goes. The ★4.4 rating is unpainted text with a glyph; by the user's task 21 decision meta text is part of its card, so Rating goes too.
- `shop-gymshark-pagination` (kept): Pagination (node 5780, the Load more button and page list) is one block and right. The page notes' 'visually hidden except two' is wrong: four page links are visible (1, 2, 3 and 17) and labelled as PageLink; the 13 collapsed 1 px items stay out as hidden nodes.
- `shop-gymshark-usp-bar` (kept): Agreed: only one slide of the stacked, clipped vertical carousel is ever visible, and the others are hidden nodes; the bar is the component.

Label changes:

- Removed `more-swatches`: The +N more-colours links are unpainted text links (inline links are typography), as on shop-allbirds where the same links are left out.
- Removed `rating`: The ★ score is unpainted text in the card's title line; meta text is part of its card by the user's task 21 decision.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): SearchField (1), NavItem (4).

Names (5 unmatched High): 2 accepted, 2 renamed, 1 not a component; added Select. Accepted as named: Logo.

- Button (→ PageLink): Page number links of the pagination; Button is too generic, and 13 of the 17 are collapsed 1 px items that are not on the page.
- SlickSlide (not a component): Slides of the USP bar's vertical carousel: only one is visible at a time, the others are clipped; the bar is the component.
- ListItem (→ PageLink): The li around each visible page link: the unit is the PageLink inside it; ListItem names no design.
- Select (accepted): Real and unlabelled: the store and language selectors in the footer are the same select control; inputs are components wherever they repeat.

### saas-linear

Review items:

- `saas-linear-icon-buttons` (kept): One component. All are icon-only buttons of the drawn app that differ in icon, size and outline; the convention makes buttons that differ only in icon one component and size and style variants, and the site's five class names are build details, not five designs.
- `saas-linear-drawn-app` (changed): Depth kept as the draft chose (issue cards, sidebar items, and since task 17 the pieces inside: icon buttons, label chips, the model tag); the user confirmed in task 21 that mock-ups keep the draft's unit kinds plus the convention's pieces, so chat messages, activity rows and the covered diff rows stay out. Ten drawn icon buttons of that depth were missed and are added to IconButton. The agent panels' minimise / expand / close glyphs are plain icons, not buttons, so they stay parts.
- `saas-linear-learn-more-name` (kept): Not a button: in the snapshot the link has no background and no border (the radius only shows on hover), so it is a text link with an arrow. ArrowLink with LearnMoreLink accepted is right; LearnMoreButton is not.

Label changes:

- Added 10 instances to **IconButton**: Icon-only buttons of the drawn app the draft missed: the hero sidebar's search and new-issue buttons, the issue header's split pair, the hero chat composer's expand, attach and send buttons (drawn as spans), and the thread composer's attach, send and send-options buttons.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): FooterLink (35).

Names (11 unmatched High): 5 accepted, 5 renamed, 1 not a component; added FooterColumn. Accepted as named: FooterLink, Ingredient, IconButton, Sidebar.

- LabelButton (→ LabelChip): Label chips of the drawn issue rows, the same LabelChip as elsewhere; these sit under the code window in the screenshot and are covered, so they stay unlabelled.
- Section (→ FooterColumn): Real: the footer's link columns (title and links), repeated five times; Section is too generic. Added under the convention's reusable-unit rule, as on saas-stripe and shop-gymshark.
- Rating (not a component): The drawn window's minimise / expand / close glyphs: plain icons, parts of the agent panel, and not a rating.
- ImageBadge (→ StatusBadge): An agent status badge (Working...) in the drawn issue rows, covered by the code window in the screenshot, so left unlabelled.
- ImageButton (→ IssueRow): Real: rows of the drawn issue list. Not labelled: the user decided in task 21 that mock-ups keep only the unit kinds the draft chose plus the convention's pieces.
- ChatMessage (accepted): Real, but not labelled: the user decided in task 21 that mock-ups keep only the unit kinds the draft chose plus the convention's pieces.
- ActionButton (→ IconButton): Icon-only buttons of the hero chat composer (drawn as spans); they are icon buttons and now labelled in IconButton.

### saas-tailwindcss

Review items:

- `saas-tailwindcss-feature-demos` (kept): Right, by the user's task 21 decision that mock-ups keep the unit kinds the draft named plus the convention's pieces: the people and easing rows stay, the property tiles, stat bars, palette swatches and filter images stay out. The demos hold no repeated buttons, inputs, badges or chips to add (Check availability is a one-off; the dark-mode phone is an image). The showcase tiles are links with real boxes in the DOM, so labelling them from the DOM is right.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): FooterLink (10).

Names (4 unmatched High): 1 accepted, 1 renamed, 2 not a component; added FooterColumn. Accepted as named: FooterLink.

- Block3 (not a component): Columns of the showcase masonry grid: layout, not a unit.
- Heading (not a component): Section headings (h2): typography.
- Card (→ FooterColumn): Real: the footer's bordered link columns, repeated three times; Card is too generic for them. Added under the convention's reusable-unit rule.

### news-bbc

Review items:

- `news-bbc-section-title` (changed): Removed. The section titles (More to explore, Also in news, Most watched...) are plain h2 text with no box or background of their own; headings are typography by the convention. The rule above them belongs to the section, not the heading.

Label changes:

- Removed `section-title`: Unpainted h2 section headings are typography by the convention, as for the sidebar titles on dash-shadcn and docs-react.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): FooterNavLink (16), LegalLink (11).

Names (6 unmatched High): 2 accepted, 2 renamed, 2 not a component; added RankedList. Accepted as named: ContentLink, Navigation.

- SectionLayout (not a component): Page sections holding a varying mix of HeroCard and StoryCards: page layout, not a reusable unit.
- AdUnit (not a component): Ad slots: left out everywhere.
- IllinoisSection (→ RankedList): Real: the Most watched and Most read modules, a title over a numbered list of RankedStory items, the same module twice (as news-verge's ranked lists). The site's code name is not a component name a developer would accept.
- HeaderAnchor (→ Button): The link wraps the Register / Sign In button with the same box: the unit is the Button, already labelled.

### news-npr

Review items:

- `news-npr-link-node` (kept): In the snapshot each li and its link or article share one box exactly (a.more-button 66 × 49, the spike articles 484 × 30 and 314 × 51), so they are one box; the inner element carries the paint (the pill's fill, the spike's top rule) and stays labelled.
- `news-npr-promo-card` (kept): Kept split by layout, as the user decided in task 21: layouts a designer asks for by different names are different components even when the site draws them with one class and modifiers. FeaturedPromoCard (presentation-media-focused, large image) and PromoCard (image beside, above or none) are two such layouts; the text-only cards differ from the image ones only by the optional image, a variant.
- `news-npr-audio-controls` (kept): Button level is right: the listen pill, the add-to-playlist button and each audio tool are buttons, and buttons are components wherever they repeat; the audio module around them is part of the card.
- `news-npr-cookie-banner` (kept): Kept out: it is a single instance, which the convention makes optional, and it is a third-party overlay rather than part of NPR's own UI.
- `news-npr-playlist-name` (kept): Not accepted. The button adds the story to the playlist; PlaylistButton would equally describe the header's My Playlist button, which opens it. AddToPlaylistButton and QueueButton say what it does.
- `news-npr-left-out` (kept): Agreed: sponsor messages are ad slots, the station finder is a single instance, and the section title bars are headings, which are typography.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): UtilityLink (1), NavItem (5), FooterLink (24).

Names (6 unmatched High): 4 accepted, 1 renamed, 1 not a component; added CarouselDots. Accepted as named: ArticleCard, IconButton, MenuItem, CookieBanner.

- AdvertisementSidebar (not a component): Sponsor message ad slots: left out everywhere.
- Rating (→ CarouselDots): Real but not a rating: the dot pager of each area carousel (which slide is showing), a painted indicator that repeats three times.

### news-techcrunch

Review items:

- `news-techcrunch-loop-cards` (kept): Kept split by layout, as the user decided in task 21: layouts a designer asks for by different names are different components even when the site draws them with one class and modifiers. Each of the six follows one loop-card modifier (featured-bg, vertical, none, horizontal, list, video), as the component notes say.
- `news-techcrunch-category-tag` (kept): Right: In Brief sits in the same place with the same type as the linked tags; whether it links is a state, not a different design, so it is a variant of CategoryTag.
- `news-techcrunch-left-out` (kept): Agreed: ad creatives are left out on every page, and the Disrupt promo box is a single instance, which the convention makes optional.

Label changes: none.

Names (7 unmatched High): 0 accepted, 6 renamed, 1 not a component.

- Card (→ StoryCard): Real, but Card is too generic, and it joins FeaturedStoryCard and StoryRow, two layouts the user decided are different components.
- ArticleCard (→ StoryRow): The li around each StoryRow: a horizontal row with a thumbnail, not a card; StoryRow is labelled on the loop card inside.
- Video (→ VideoItem): An item of the video carousel, not a video player; VideoItem is labelled inside the li.
- LargeArticleCard (not a component): Whole hero-package sections holding several story cards and a button: page layout, not a card.
- Post (→ HeadlineItem): The li around each Most Popular headline; Post is the WordPress class, and the unit is the HeadlineItem inside it.
- SmallCard (→ HeadlineItem): A bulleted headline with no image or box, not a card: the HeadlineItem layout.
- NewsletterSignupItemSelect (→ NewsletterOption): The button fills the option card's box: the unit is the NewsletterOption, already labelled; the generated name repeats the class.

### news-verge

Review items:

- `news-verge-meta-line` (changed): Removed, by the user's task 21 decision: the timestamp is unpainted text and the comment count an unboxed icon-and-number link in the meta line; meta text belongs to its card, like the bylines beside them, which are not labelled either.
- `news-verge-avatar` (kept): Kept: the user decided in task 21 that avatars are components wherever they repeat; the author photo repeats on all 22 quick posts.
- `news-verge-card-split` (kept): Kept split by layout, as the user decided in task 21: layouts a designer asks for by different names are different components even when the site draws them with one class and modifiers. LeadStoryCard's two widths are one image-above layout (size is a variant).
- `news-verge-left-out` (kept): Agreed: ads and their slots are left out everywhere, the privacy banner is a third-party overlay and a single instance, and the Kicker card and the PMC bar are single instances (optional). GalleryArrow from the DOM is a pair of real buttons.

Label changes:

- Removed `timestamp`: Unpainted meta-line text; the user decided in task 21 that meta text (times, counts) is part of its card, not a component.
- Removed `comment-count`: An unboxed icon-and-number link in the meta line; meta text is part of its card by the user's task 21 decision.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): NavItem (6), FooterLink (17).

Names (8 unmatched High): 4 accepted, 2 renamed, 2 not a component; added Badge, RankedList. Accepted as named: NavLink, TopNavigation, Carousel.

- Button (not a component): The headline links of the story cards: unpainted headings, typography and a part of each card.
- MAd (not a component): Ad units: left out everywhere.
- Badge (accepted): Real and unlabelled: the red Optimizer and Hands-on labels on story cards are painted badges, which the convention labels wherever they repeat.
- Pnbklw0 (→ RankedList): Real: the Most Popular and Most Discussed modules, a title over a numbered list of RankedStoryItems, the same module twice (as news-bbc's). A hashed class is not a name.
- Modal (→ PrivacyBanner): Real but not a modal: a non-blocking privacy notice bar across the page. A third-party single instance, left unlabelled.

### dash-tabler

Review items:

- `dash-tabler-table-rows` (kept): One component. All five are Tabler's tbody rows with the same height, padding and dividers; the columns are content. The convention lists table rows as one piece kind, and TableHeaderRow is already one component across tables.
- `dash-tabler-flag` (kept): Kept, by the user's task 21 decision that avatars and flags are media components labelled wherever they repeat (unlike icons): the flag is a painted 20 × 16 image chip that repeats in every invoice row.
- `dash-tabler-card-families` (kept): Checked each family against the screenshot: StatCard, MiniStatCard, ChartCard and TableCard are each one composition. PromoCard is kept as one: both are call-to-action cards built on the same card with a headline, text and one button; the stamp icon and the gradient are styling variants.
- `dash-tabler-status-dot` (kept): One component: the same 8 px Tabler status-dot in three places; placement is not a design difference, and the convention calls status pills and dots one piece kind.

Label changes:

- Moved labels from an unpainted wrapper to the link or button inside it (Q4): NavItem (9), FooterLink (5).

Names (5 unmatched High): 1 accepted, 4 renamed, 0 not a component. Accepted as named: TableRow.

- Dropdown (→ NavItem): These are the primary nav's items (the link and its dropdown toggle); Dropdown names the menu they open, not the item.
- SmallTableRow (→ TableRow): Real, but size is a variant: these are the same Tabler table rows as the others, one TableRow component.
- TableRow2 (→ TableRow): Real, but a numbered name is not a design-system name; these are TableRow.
- ListInlineItem (→ FooterLink): The class name, not a component name: three are footer links (labelled FooterLink on the link); the fourth is the copyright line, which is text.

### dash-adminlte

Review items:

- `dash-adminlte-checkbox` (kept): Kept: the icheck wrapper is what the user sees as the checkbox (its ::before draws the box); the hidden input is not labelled. The miss is the extractor's pseudo-element limit, not the label.
- `dash-adminlte-calendar` (kept): Kept: the convention treats a calendar grid as a table, so its week rows are labelled, and the month arrows are clickable controls. The knob inputs are parts of KnobStat and the drag handles are icons.
- `dash-adminlte-table-rows` (kept): Yes: the only table on the page is the calendar inside its card, and its six week rows are labelled (CalendarWeekRow). No other table rows exist in the DOM.

Label changes:

- Removed `sidebar-nav-header`: EXAMPLES, MISCELLANEOUS and the other li.nav-header lines are unpainted section titles: headings are typography in the convention, as docs-react's sidebar section titles are.
- Added **Avatar** (4 instances): Round user photos (the sidebar user panel and the Direct Chat messages) are avatars, which the user decided in task 21 are components wherever they repeat. The fourth chat avatar is clipped out of the scrolled message list and stays out; the contacts pane is hidden off-canvas.
- Moved labels from an unpainted wrapper to the link or button inside it (Q4): SidebarNavItem (21), BreadcrumbItem (1).

Names (4 unmatched High): 1 accepted, 0 renamed, 3 not a component. Accepted as named: NavItem.

- UserCard (not a component): These are the Direct Chat card's contacts pane, which AdminLTE parks off-canvas until it is toggled: hidden nodes are not candidates, so nothing here is on the page to name.
- NavHeader (not a component): The sidebar section titles (EXAMPLES, LABELS...) are unpainted headings: typography by the convention.
- Input (not a component): The knob's value readout: an unboxed number drawn inside each KnobStat dial, a part of the knob, not a text field.

### dash-mui

Review items:

- `dash-mui-chart-card-sparkline` (kept): Both joins hold. Sessions, Page views and Users by country are each a card with a title and a chart (the donut card adds a country list under its chart); a designer calls all three chart cards. The stat cards' area sparklines and the grid's Daily Conversions bars are both axis-free mini charts, MUI's SparkLineChart in line and bar form.
- `dash-mui-grid-header-row` (kept): Left out, as the convention says: the grid's header row is the page's only one, and header rows are labelled when they repeat across tables.
- `dash-mui-left-out` (kept): Agreed. The 20 grid rows, the 8 tree rows and the 4 country rows are in the DOM under main's scroll and match their structure; the cookie card, the notification dot and the pagination bar are single instances.

Label changes:

- Added **Flag** (4 instances): The country flags in the Users by country rows are flag images (drawn as SVG), which the user decided in task 21 are media components like avatars, labelled wherever they repeat (as dash-tabler's Flag).

Names (6 unmatched High): 1 accepted, 2 renamed, 3 not a component. Accepted as named: IconButton.

- MuidatagridColumnHeader (not a component): Column header cells are parts of the grid's header row; and the convention leaves this grid's only header row out.
- Badge2 (→ Chip): Real, but a numbered name is not a design-system name: these are MUI Chips (the trend chips on the stat cards), labelled as Chip.
- Muibadge (not a component): A wrapper sharing the icon button's box; the unit is the IconButton (labelled), and MUI's Badge here only adds the 8 px dot.
- Muilist (not a component): Plain list containers of the side menu's items; the SideMenu and its SideMenuItems are the components.
- Modal (→ CookieConsentCard): Real but not a modal: a non-blocking cookie-preferences card with two buttons. A single instance, left unlabelled as the convention allows.

### dash-vuestic

Review items:

- `dash-vuestic-card-compositions` (kept): ChartCard holds: four va-cards whose body is a chart (bars, donut, area, map) under a small caps title, which a designer calls chart cards, as on dash-mui and dash-tabler. Support & Consulting and About are unboxed icon-and-text links in the navbar, so NavbarItems; the boxed Export and View all projects buttons are Buttons.

Label changes: none.

Names (3 unmatched High): 0 accepted, 1 renamed, 2 not a component.

- CardTitle (not a component): A card's title is a heading inside the card: typography and a part of the card.
- DataTableTableTh (not a component): Header cells are parts of the TableHeaderRow, which is labelled.
- Navigation (→ Breadcrumb): The nav holds the page's breadcrumb trail (Dashboard / ...); Navigation is too generic for it.

### docs-svelte

Review items:

- `docs-svelte-sidebar-link-node` (kept): The a stays labelled, as the user decided in task 21: when an unpainted li is bigger than the link inside it, the link (the tightest box) carries the label.
- `docs-svelte-left-out` (kept): Agreed: Edit this page and llms.txt are an unpainted pair of icon-and-text links under the article (docs-vue leaves its Edit link out too), and the JS/TS toggle is a single control.

Label changes: none.

Names (1 unmatched High): 0 accepted, 0 renamed, 1 not a component.

- Badge (not a component): The ⌘ K key hints inside the search button: glyphs and a part of the button, not badges.
