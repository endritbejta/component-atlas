# Component Atlas 0.1.0: tester handout

Thank you for trying Component Atlas. It lists the UI components of the page you are on (cards,
buttons, links, navigation, form controls) by finding the structures the page repeats. It runs
entirely in your browser: no account, no server, no analytics. Nothing you scan leaves your
computer unless you export it yourself.

## Install (2 minutes, desktop Chrome 116 or later)

1. Unzip `component-atlas-0.1.0-chrome.zip` into a folder you will keep. Chrome loads the extension
   from that folder, so don't delete it while you test.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder.
4. Click the puzzle-piece icon in the toolbar, then the pin next to **Component Atlas**.

## Use it

1. Open a site you know well, then click the **Component Atlas** icon. The side panel opens.
2. Click **Scan page**. A few seconds later the panel lists the page's components, most
   instances first.
3. **Hover** a row to outline every instance on the page. **Click** it to pin the outlines.
   **X-ray** outlines every listed component at once.
4. **›** opens a component: why it has its name, its confidence, its variants and its instances
   (click one to scroll to it).
   - **High** means the name comes from the page itself, such as a label, a class or a role.
   - **Medium** means it is likely a component, but the engine is less sure of it, or its name is
     a guess from its structure.
5. **Fix what is wrong.** In a component’s detail view, use **Rename**, **Not a component** or
   **Merge…**, or **Split off** next to a variant. Your fixes are kept for that page and
   re-applied when you scan it again. **Undo** above the list takes back the last one.
6. **Export** the list as **JSON** or **Markdown** with the buttons above the list.

## What we ask you to note

For each page you scan, write down the number of corrections the panel shows above the list
("3 overrides"). A page you did not correct shows no number: write 0.

| Site (category is enough: shop, SaaS, docs, news, dashboard, internal, other) | Corrections |
| ----------------------------------------------------------------------------- | ----------- |
|                                                                               |             |
|                                                                               |             |
|                                                                               |             |
|                                                                               |             |
|                                                                               |             |

Please also note, in your own words, anything that confused you or that you expected and did not
find.

## Good to know

- Chrome's own pages (`chrome://…`, the Chrome Web Store) cannot be scanned.
- Outlines of components inside an open modal dialog are drawn under it.
- Names are the page's words, not your design system's: rename freely.
- To remove the extension and all its data, click **Remove** on its card in `chrome://extensions`.
