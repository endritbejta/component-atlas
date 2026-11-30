# Component Atlas privacy policy

_Draft for the Chrome Web Store listing. Effective from the first published version. Fill in the
contact line before publishing._

Component Atlas is a developer tool that finds reusable UI components on a web page. It runs
entirely in your browser. It has no server, no account and no analytics, and it never sends
anything it reads or stores to anyone.

## What it reads

Only the tab you choose, only when you ask. Clicking the toolbar icon opens the side panel and
gives the extension temporary access to that one tab (Chrome's `activeTab`); the access ends when
the tab navigates to another site. When you click **Scan page**, the extension reads the page's
structure: element tags, roles, class names, a few attributes (`type`, `href`, `aria-label`,
`data-testid`, `name`), positions and sizes, a quantised summary of computed styles, and short
text samples of at most 40 characters (leave them out with **No text**). It never reads form
values or passwords: a password field is recorded by its type only. It cannot read pages Chrome
protects (`chrome://` pages, the Chrome Web Store, other extensions).

Thumbnails are pictures of the visible part of the tab, taken with Chrome's `captureVisibleTab`
while the scanned tab is showing, and cropped to one instance of each component.

## What it stores, and where

Everything is stored in the extension's own IndexedDB database, on this device, in this Chrome
profile. Nothing is synchronised.

| Stored           | What it holds                                                                                                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages            | The page's address without its query string or fragment (`https://shop.example.com/shoes`), and when it was last scanned.                                                                                                                                 |
| Scans            | When each scan ran, the extension's version, the scan options, counts, timings and a hash of the page's structure.                                                                                                                                        |
| Analyses         | The components found: their names, categories, structure descriptions (tag names), class names, `data-testid` values, style summaries, and the evidence for each name. The page's text samples are not kept: the snapshot they were part of is discarded. |
| Thumbnails       | Small WebP images (about 1 to 8 KB each) of component instances, as they appeared on screen. They may show anything the page showed there, including personal information on a page you were signed in to.                                                |
| Your corrections | Renames, merges, splits and "not a component" marks, per page.                                                                                                                                                                                            |

Limits: the latest 20 scans of each page and at most 100 MB in all, thumbnails included; older
scans are deleted automatically, oldest first, with their thumbnails. A scan's thumbnails may take
at most 2 MB.

## What it never does

- It sends nothing over the network: no page content, no thumbnails, no URLs, no usage data. It
  makes no network requests of its own.
- It has no content script on other pages: its code runs in a tab only after you click its icon
  there and scan.
- It does not sell, share or transfer data to anyone, and does not use it for anything but showing
  you the inventory of the page you scanned.

Data leaves the browser only when you export it yourself: **JSON** or **Markdown** in the panel
downloads a file to your computer. An export holds the component inventory, without text samples,
URL queries or element positions; thumbnails are included only when you tick **Thumbnails** before
exporting.

## How to delete it

- **Delete** on a scan in **History** removes that scan, its analysis and its thumbnails.
- **Clear site data** in **History** removes every scan, thumbnail and correction of the site.
- Removing the extension from Chrome deletes all of its data.

## Permissions, and why each is needed

| Permission  | Why                                                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | Temporary access to the tab whose toolbar icon you clicked: to read its structure when you scan, and to capture thumbnails of it. No access to any other tab, and none until you click.        |
| `scripting` | To run the scanner and the highlight overlay in that tab when you scan; nothing is injected anywhere else.                                                                                     |
| `storage`   | Requested for the local history. (Note for review before submission: the history uses IndexedDB, which needs no permission, and no `chrome.storage` API is called. See docs/store-listing.md.) |
| `sidePanel` | To show the inventory in Chrome's side panel next to the page.                                                                                                                                 |

The extension has no host permissions: it cannot read any site on its own.

## Changes and contact

A change to this policy is published with the version of the extension it applies to.

Contact: _[the publisher's support email, to be filled in before submission]_
