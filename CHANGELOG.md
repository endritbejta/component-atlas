# Changelog

What changed in Component Atlas, for the people who use it. Versions are the extension's
(`apps/extension/package.json`, the version Chrome shows).

## Unreleased

### Changed

- **A tidier list.** Shapes the engine finds repeated but cannot name (it would call them
  `Block` or `LargeBlock`) now wait in a collapsed **Unnamed shapes** group under the main list,
  with their count. Click the group to see them; a search always includes them. Nothing is
  removed: rename one and it joins the main list.
- **Fewer duplicates.** When a page lists the same component side by side in different looks
  (an article entry with and without a code sample, a card with an image or an icon), they now
  come out as one component with variants instead of several.
- **Expect fewer corrections.** Turning the list into what a reviewer would call the page's
  components now takes about 15 corrections on a typical test page, down from about 18. Some of
  that is a fairer count, some is the two changes above. Most of what is left is renaming.
- **Rows of text links are found.** A line of links with only separators between them, like
  `new | past | comments` or a footer's `Guidelines · FAQ · API`, is now listed as links instead
  of being read as a sentence.
- **One button, however it is written.** A button written as a link in one place and as a
  button in another, with the same style classes, now comes out as one component.
- **Better names from the page's own classes.** Design systems that glue their prefix to the
  name, such as Material UI's `MuiListItem`, now give `ListItem` instead of `MuilistItem`. A
  clickable item whose class says what it is, such as a sidebar item or a pill, is named that
  instead of `Button`.

### Known limits

- **Accuracy is still measured against AI-reviewed labels.** 0 of the 24 test pages have a human
  review yet, so take every figure here as an estimate.
- **Some components are still missed.** About a third of what the engine misses appears only
  once on a page; the engine lists what repeats, so you will not see those unless they are page
  regions such as a header or a sidebar. Others look exactly like a bigger component or sit
  inside one as a part.
- **Finding more can mean more to fix.** A newly found component sometimes arrives with the
  wrong name or grouped with a look-alike: the header and footer link rows of one news site come
  out as one `Link` component. Split or rename it in the panel.
- **Names are still the page's words.** When the page never says "vote button" or "colour
  swatch", the engine cannot either. Two components with the same name are told apart by a
  qualifier (`LargeCard`, `Button2`); rename them if that reads oddly.

## 0.1.0 (release candidate, 2026-12-13)

The first release for testers. Component Atlas scans the page you are on and lists its UI
components: repeated cards, buttons, links, navigation, form controls and badges, grouped by
structure and style, with a name, a category and their variants. Everything stays in your
browser.

### What it does

- **Scan any page** from Chrome's side panel: click the toolbar icon, then **Scan page**. It works
  on whatever framework built the site, because it reads the rendered page. **Deep** scrolls
  through the page first so lazy content renders; **No text** keeps text samples out of the scan.
- **The inventory** lists the components, most instances first, with a thumbnail, a name, a
  category, and the number of variants, member looks (atoms) and instances. Search it with `/`.
- **See them on the page.** Hover a row to outline every instance, click it to pin the outlines
  with numbered badges, or turn on **X-ray** to outline every listed component at once. Click an
  instance in the detail view to scroll to it.
- **The detail view** (`›` on a row) shows why the component got its name, how confident the
  engine is (**High**, or **Medium** for a likely component it is less sure of, or could only
  name by a guess, with the reason it is not High),
  its style, its variants (select one to outline only its instances), its parts and its instances.
- **Correct it.** Rename a component, mark it "not a component", merge two, or split a variant
  off. Your corrections are kept per page and re-applied every time you scan it again; the number
  above the list counts them.
- **History.** Every scan is saved on your device; reopen or delete past scans of a page,
  or clear a whole site.
- **Export** the inventory as JSON (validated by a published JSON Schema,
  `schemas/inventory-v2.schema.json`) or Markdown, thumbnails optional.
- **Fast and quiet.** A 5,000-element page scans in about 0.7 s and a 20,000-element page in about
  1.2 s on an Apple M4 laptop, without freezing the page.

### Privacy and permissions

No account, no server, no analytics: nothing leaves your browser unless you export it. The
extension asks for three permissions only, `activeTab`, `scripting` and `sidePanel`, and reads a
tab only after you click its icon there. See [the privacy policy](docs/privacy-policy.md).

### Known limits

- **Accuracy is measured against AI-reviewed labels, not yet human-reviewed ones.** On 24 real
  pages the grouping is right about 85% of the time (precision 0.850) and finds about 80% of what
  a reviewer would call a component (recall 0.796); two thirds of High-confidence names (67%) are
  ones the reviewer accepted. A person has not yet checked those labels, so take the figures as
  an estimate (`docs/mvp-checklist.md`).
- **More components are Medium than in earlier builds.** High now means the engine found a name
  in the page itself (a label, a class, a test id or a role) as well as a strong score. A Medium
  component is often still a real component, with a name guessed from its structure.
- **Expect to correct a fair amount on each page.** Turning the list into exactly what a reviewer
  would call the page's components takes about 18 corrections on a typical test page. Most of
  them are renames and "not a component": parts of product illustrations, layout blocks, and names
  the page itself does not give. Fix what matters to you; the list does not have to be perfect to
  be useful.
- **Some page structures are grouped too eagerly or split apart:** a site's many text links can
  come out as one large "Button" component, and story cards of different layouts can merge into
  one. One component that comes in several looks can be split into several, less often now when
  its class names say it is one. Code-editor lines and heading anchors on documentation pages
  can be listed as components; lines in an editor that marks itself as a text box, and headings
  whose words sit in their own anchor link, are now left out.
- **Names are the page's words, not your design system's.** The engine cannot know a vote arrow is
  a "VoteButton" or a colour swatch is a "Swatch" unless the page says so; rename them.
- **Outlines sit under the browser's top layer**, so instances in an open modal dialog or popover
  are outlined in the right place but covered by it.
- **Capture all can miss thumbnails** on some pages, most of them on a few documentation and
  dashboard pages; when it captures none (a dialog over the page, say), the panel says why.
- **Thumbnails show what was painted**: an instance under an overlay, or content that loads late,
  may come out partly hidden.
- **Desktop Chrome 116 or later only.** Chrome's own pages (`chrome://`, the Web Store) cannot be
  scanned.
