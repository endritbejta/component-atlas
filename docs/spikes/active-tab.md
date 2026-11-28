# Spike: when is `activeTab` granted while the side panel is open?

**Date:** 2026-11-28 · **Browser:** Chromium 159.0.8154.6 (Playwright 1.65.1 build), headless, macOS

## Question

Component Atlas has no host permissions. It reads pages only through `activeTab` +
`chrome.scripting.executeScript`, triggered from the side panel. When exactly does Chrome grant
`activeTab` in that setup, and how long does the grant last?

## Method

Throwaway probe extensions (and later the real build) loaded with `--load-extension` into a
Playwright persistent context. A toolbar click was simulated with the CDP command
`Extensions.triggerAction`, called on the browser endpoint (`--remote-debugging-port`,
`--enable-unsafe-extension-debugging`) with the page's `tab` target. Access was probed by calling
`chrome.scripting.executeScript` on the tab from the service worker and from a button in the side
panel. The panel button was pressed with trusted CDP `Input.dispatchMouseEvent` events, so the
click counted as a user gesture.

Two ways of opening the panel were compared:

- **A.** `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` (the original plan)
- **B.** `openPanelOnActionClick: false` plus `chrome.action.onClicked` → `chrome.sidePanel.open({ windowId })`

## Findings

| Event                                                | A: `openPanelOnActionClick`                              | B: `onClicked` + `sidePanel.open`                       |
| ---------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| Before any toolbar click                             | no access                                                | no access                                               |
| Toolbar click (panel opens)                          | **no access**. Panel opens, `activeTab` is _not_ granted | **access granted**                                      |
| Click a button inside the panel                      | no access. A panel gesture never grants `activeTab`      | access (from the toolbar click)                         |
| Same-origin navigation in the tab                    | no access                                                | access kept                                             |
| Cross-origin navigation in the tab                   | no access                                                | **access revoked**                                      |
| Toolbar click again with panel open                  | panel _closes_ (the click toggles it)                    | access re-granted, panel stays open                     |
| Another tab focused, then scan the granted tab by id | n/a                                                      | access kept (the grant is per tab, not "while focused") |

Other observations:

- **`file://`:** extensions loaded with `--load-extension` get "Allow access to file URLs" turned
  on by default. With it on, `activeTab` covers `file://` pages. With it off, the toolbar click
  grants nothing on a `file://` tab and `tab.url` stays hidden. The resulting error looks exactly
  like an ungranted `https://` tab ("Cannot access contents of the page…"). The panel therefore
  can't tell a local file from "not granted yet". When file access is off, it adds the file-URL hint
  to the no-access message.
- **Chrome Web Store:** after the toolbar click `tab.url` is visible, and injection fails with
  "The extensions gallery cannot be scripted." The panel spots the URL before it tries to inject.
- **`chrome://` pages:** the toolbar click grants nothing and `tab.url` stays hidden. Injection fails
  with "Cannot access a chrome:// URL", which maps to `restricted_page`.
- **Extension pages:** Playwright doesn't list the side panel in `context.pages()`, but it does show
  up as a `page` target over raw CDP.

## Decision taken in task 1

The extension uses **B**. With A, the panel can never inject, so no page could be scanned without
host permissions. `apps/extension/src/entrypoints/background.ts` explains this in a comment. This
replaces the plan's `openPanelOnActionClick: true`. The UX is the same (one toolbar click opens the
panel), except that a second click re-grants access instead of closing the panel.

The panel maps the outcomes to three messages: a result, "can't scan this page"
(`restricted_page`), or "click the toolbar icon, then scan again" (`no_access`, plus the file-URL
hint when relevant).

`apps/extension/e2e/scan.spec.ts` keeps these findings as regression tests: granted after a
toolbar click, not granted without one, revoked after a cross-origin navigation, and `file://`
with file access turned off. Its `ExtensionBrowser.clickToolbarIcon` is the same CDP technique
used for this spike.

## Recommended fallback: optional per-origin host permission, asked in context

`activeTab` resets on every cross-origin navigation, so a user browsing a multi-page site would
have to click the toolbar icon again on every new origin. Recommended for a later task:

1. Declare `"optional_host_permissions": ["https://*/*", "http://*/*"]`. Optional permissions add no
   install-time warning, so install-time permissions stay `activeTab`, `scripting`, `storage` and
   `sidePanel`.
2. After a successful scan, `tab.url` is known (it's visible under the `activeTab` grant). Show an
   "Always allow on example.com" control in the panel. Its click handler calls
   `chrome.permissions.request({ origins: [`${origin}/*`] })` synchronously (it needs the gesture).
3. Before injecting, check `chrome.permissions.contains({ origins: [...] })`. If the origin is
   granted, scanning works without a toolbar click, even after the tab navigates away and back.
4. Under Settings, list granted origins and remove them with `chrome.permissions.remove`.

Don't ask for the permission up front, and don't ask for `<all_urls>`. Ask per origin, only after
the user has scanned that site at least once.

## Not verified

- **A physical toolbar click.** All clicks went through CDP `Extensions.triggerAction`. As far as we
  know it runs the same action path as a real click: it opened the panel, and in setup B it fired
  `onClicked` and granted `activeTab`. Still, a 1-minute manual check in branded Chrome is worth
  doing: load `apps/extension/.output/chrome-mv3`, open a normal page, click the icon, press
  **Scan page**, and expect a count. Then navigate to a different site, press **Scan page**, and
  expect the "click the toolbar icon" message.
- **The keyboard shortcut** (`_execute_action` command) and **context-menu** grants. Not tested; no
  `commands` or `contextMenus` are declared.
- **Headed mode and branded Google Chrome.** Only headless Chromium was tested. Note that branded
  Chrome 137+ ignores `--load-extension`, which is why the tests use Playwright's Chromium.
- **`chrome.permissions.request` from the side panel.** Part of the fallback; not tried yet.
