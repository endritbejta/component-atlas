# Gate 1 user validation kit

Plan §10 and §11 gate Phase 2 on two things: detection quality (B-cubed precision ≥ 0.80 and
recall ≥ 0.70, measured by `pnpm atlas eval`) and users. This kit covers the users:

- **Recruit** 10 target users, ideally design-system or front-end engineers.
- **Each scans** at least 5 sites they know well (their own product, a client's, a site they
  maintain).
- **Success signal:** 6 of 10 say they would use it weekly, and the median number of
  corrections per page is 5 or fewer.
- **Pivot signal (precision, not this kit):** if precision stays below 0.70 after tuning, narrow
  the promise to buttons, cards, navigation and forms.

Component Atlas is local-first: it has no telemetry and no tracking, and this kit adds none.
Everything below is observed in the session or reported by the tester. Nothing is collected from
the extension, and testers never send their scans, exports or thumbnails unless they choose to
share a screen.

This page is all a facilitator needs to run a session. The tester gets the one-page
[tester handout](gate-1-tester-handout.md) with the package; the release's known limits, which
are fair to mention if a tester asks, are in [`CHANGELOG.md`](../CHANGELOG.md).

## Before the session (facilitator)

1. Build the package, release 0.1.0:

   ```bash
   pnpm zip
   ```

   This writes `apps/extension/.output/component-atlas-0.1.0-chrome.zip` and checks it. Send it
   to the tester with [`docs/gate-1-tester-handout.md`](gate-1-tester-handout.md) (as a PDF or
   printed). (`pnpm build` writes the same extension, unzipped, to
   `apps/extension/.output/chrome-mv3/`.)

2. Ask the tester to have Chrome 116 or later on a desktop and a list of five sites they know
   well, at least two of them their own work. Pages behind a sign-in are fine: nothing leaves
   their browser.
3. Open a copy of the [results table](#results) and give the tester an id (T1…T10). Record no
   names in it.

## Install (tester, 2 minutes)

1. Unzip `component-atlas-0.1.0-chrome.zip` into a folder you will keep (Chrome loads the
   extension from it; deleting the folder removes the extension). If you were given the
   `chrome-mv3` folder, use it as it is.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked**
   and choose that folder.
3. Pin it: click the puzzle-piece icon in the toolbar, then the pin next to **Component Atlas**.
4. To remove it afterwards, click **Remove** on its card in `chrome://extensions`. That deletes
   all its data.

## The session (15 minutes)

The facilitator reads each task aloud, then watches without helping. If the tester is stuck for
a minute, note it and move on. Ask them to think aloud. Time is approximate.

| Minutes | Task (read aloud)                                                                                                                                                      | Note down                                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 0–2     | "Open the first site on your list. Click the Component Atlas icon in the toolbar, then **Scan page**."                                                                 | Did they find the icon and the button unaided? Scan time shown.                                                  |
| 2–5     | "Look through the list. Tell me which of these you would call a real component of this site, and which you would not."                                                 | Components they reject, and why. Names they find wrong. Whether they open a Medium one and what they make of it. |
| 5–7     | "Pick a component you know. Hover it, then click it, and check the outlined instances on the page. Open its details with ›."                                           | Missed or extra instances they point out.                                                                        |
| 7–10    | "Fix what you disagreed with: rename, merge, split or hide components until the list is one you would accept." Then: "Read me the number of overrides above the list." | The override count (corrections for this page).                                                                  |
| 10–13   | "Do the same, quickly, on two more sites from your list." (Scan, skim, fix, read the count.)                                                                           | The override count per page.                                                                                     |
| 13–15   | "Export the inventory as JSON or Markdown and tell me what you would do with the file, if anything."                                                                   | What they would use the export for, or that they would not.                                                      |

The remaining two of the five sites can be scanned by the tester alone afterwards, reporting the
override count for each on their handout.

### Counting corrections

`pnpm atlas eval` prints an **offline estimate** of this count, "Corrections per page" (README,
"Corrections per page (offline Gate 1 estimate)"). It is the fewest overrides that turn the
engine's list, as the panel shows it by default, into the eval's labels. An AI pass reviewed those
labels; no person has yet. It is an engineering yardstick, **not the Gate 1 measurement**: Gate 1
counts what testers correct on their own sites, read off the panel as below.

Since task 27, the estimate follows the written labelling convention. A verdict judges the
component, and an unlabelled single instance nobody judged is not counted. It also counts only
the panel's main list. The report shows the older reading beside it, so the change of definition
is visible: on all 24 pages the median is 18 under task 26's reading and 15 now (engine 0.12.0).
That is still an offline figure on AI-reviewed labels, not a tester's count.

The **override count** is the number the panel shows above the list ("3 overrides"); a page with
no corrections shows none, which counts as 0. Every rename, "Not a component", merge and split
adds one. **Undo** and **Show again** (on a hidden component) take theirs back, so the count is
the corrections the tester kept. The count belongs to the page, not the scan: rescanning keeps it,
and corrections that no longer fit a rescan are still counted, listed as "unmatched". Read it
before the tester moves on, while the page is still open.

### If the tester gets stuck

What a tester may see in 0.1.0, and what to say once the minute is up (note that they needed it):

| They see                                                        | Say                                                                                                                          |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| "Component Atlas needs your OK to read this tab."               | "Click the Component Atlas icon in the toolbar again, then Scan page." Access lasts until the tab goes to another site.      |
| "Saved scan from …, read-only." and no Rename button            | "That is the last scan of this page. Click Rescan." Corrections are made on a fresh scan.                                    |
| "Can't scan this page."                                         | Chrome's own pages and the Web Store cannot be scanned: pick another site.                                                   |
| "The page navigated or reloaded, so highlights are off."        | "Click Scan again." Outlines need a scan of the page as it is now.                                                           |
| "Medium" in a component's detail view, and asks what it means   | "The tool thinks it is a component but is less sure, or guessed its name." Don't say more before question 8.                 |
| "Unnamed shapes" under the list, and asks whether to fix them   | "Those are shapes the tool could not name. Open them only if you want to; nothing there counts unless you change it."        |
| Outlines hidden behind an open dialog                           | A known limit: outlines draw under modal dialogs. Close the dialog.                                                          |
| "Capture all could not capture any of the … missing thumbnails" | "Close the dialog or banner over the page, if there is one, then Capture all again." Thumbnails are not needed for any task. |

## Questionnaire (5 minutes, after the session)

Ask in this order, read as written, without prompting answers. Record the tester's own words for
the open questions.

1. Which sites did you scan? (Category only: e-commerce, SaaS, docs, news, dashboard, internal
   tool, other.)
2. In your current work, how often would you use a tool like this?
   _Daily · weekly · monthly · less often · never_
3. What, if anything, would you use it for? (Open.)
4. What did it get wrong that mattered to you? (Open.)
5. What did you expect it to do that it did not? (Open.)
6. If Component Atlas disappeared tomorrow, what would you miss, if anything? (Open.)
7. Is there any part of it you would pay for, yourself or through your company? Which part, and
   why? (Open; "no" is a fine answer.)
8. How much did you trust the names it gave components?
   _Not at all · a little · mostly · completely_
9. Anything else? (Open.)

Question 2 is the Gate 1 question: **"daily" or "weekly" counts as weekly use**. Don't explain the
gate to the tester before they answer.

## Results

One row per tester. Corrections are the override counts read in the session (or reported for the
sites scanned alone); the median is over that tester's pages.

| Tester | Role | Date | Sites (categories) | Corrections per page | Median corrections | Q2: how often | Weekly? (Q2 daily or weekly) | Q6: would miss | Q7: would pay for | Notes |
| ------ | ---- | ---- | ------------------ | -------------------- | ------------------ | ------------- | ---------------------------- | -------------- | ----------------- | ----- |
| T1     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T2     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T3     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T4     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T5     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T6     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T7     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T8     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T9     |      |      |                    |                      |                    |               |                              |                |                   |       |
| T10    |      |      |                    |                      |                    |               |                              |                |                   |       |

### Gate 1 summary

| Signal                                      | Target       | Result |
| ------------------------------------------- | ------------ | ------ |
| Testers who would use it weekly (Q2)        | ≥ 6 of 10    |        |
| Median corrections per page, over all pages | ≤ 5          |        |
| B-cubed precision, reviewed labels (§10 #2) | ≥ 0.80       |        |
| B-cubed recall, reviewed labels (§10 #3)    | ≥ 0.70       |        |
| **Gate 1**                                  | all of these |        |

Fill the last two rows from `pnpm atlas eval` once every page's labels are `reviewed`
([`docs/mvp-checklist.md`](mvp-checklist.md), items 1–3).
