# Butter Bloom: the panel's design

The side panel and the page overlay's highlight chrome follow the **Butter Bloom**
mockup ([`butter-bloom-mockup.webp`](butter-bloom-mockup.webp)): a warm, light
developer tool with dark type, one yellow primary action and few borders.

## One source of truth

- **Tokens:** [`apps/extension/src/design/tokens.ts`](../../apps/extension/src/design/tokens.ts).
  It holds the fixed palette (the only colour literals in `src`), the semantic
  colour tokens components use (`--surface-*`, `--text-*`, `--accent*`,
  `--border`, `--status-*`, `--focus-ring`) and the spacing, radius, type and
  control scales.
- **Where they apply:**
  - the panel adopts them on `:root` before its first render (`sidepanel/main.tsx`)
  - the overlay adopts them inside its closed shadow root (`content/overlay/overlay.ts`)
- **Primitives:** [`apps/extension/src/panel/ui`](../../apps/extension/src/panel/ui)
  - `Button` (primary, secondary, ghost, danger, link)
  - `Notice` (info, warning, error)
  - `StatTile`, `Badge`, `Checkbox`, `Switch`, `Icon`
- **Layout:** the layout classes are in `sidepanel/style.css`, which reads only
  `var(--token)`s.
- **Enforcement:** `src/design/design-tokens.test.ts`, part of `pnpm test:unit`,
  fails when:
  - the palette drifts from the table below
  - a colour literal (hex, `rgb()`/`hsl()`…, or a named colour in CSS) appears
    outside `tokens.ts`
  - any value or variable of the retired palette comes back (including a
    `prefers-color-scheme` dark block)
  - a style reads a custom property nobody defines
  - a documented contrast pair falls below AA

| Role              | Hex       | Token                                                |
| ----------------- | --------- | ---------------------------------------------------- |
| Main background   | `#FFFCF4` | `--surface-base`                                     |
| Secondary surface | `#FFF7E5` | `--surface-secondary`, `--surface-hover`             |
| Elevated surface  | `#F7EBCF` | `--surface-raised`                                   |
| Primary accent    | `#F5C84C` | `--accent`                                           |
| Secondary accent  | `#E9AC25` | `--accent-strong`, `--status-info`                   |
| Primary text      | `#17191F` | `--text-primary`, `--text-on-accent`, `--focus-ring` |
| Secondary text    | `#74716A` | `--text-secondary`                                   |
| Borders           | `#E9DFC9` | `--border`                                           |
| Success           | `#35A879` | `--status-success`                                   |
| Warning           | `#D88B32` | `--status-warning`                                   |
| Error             | `#D95C5C` | `--status-error`                                     |

The selected row's tint is `color-mix()` of 22% primary accent into the main
background. It is derived from the palette, not a colour of its own.

## Contrast (WCAG 2.x AA)

Every pairing the design uses. These are computed from the palette by
`src/design/contrast.ts` and asserted by the test:

| Foreground              | Background                 | Ratio   | Needs | Use                                        |
| ----------------------- | -------------------------- | ------- | ----- | ------------------------------------------ |
| primaryText `#17191F`   | mainBackground `#FFFCF4`   | 17.14:1 | 4.5:1 | Body text, names, counts                   |
| primaryText `#17191F`   | secondarySurface `#FFF7E5` | 16.47:1 | 4.5:1 | Text in tiles, notices, search, hover rows |
| primaryText `#17191F`   | elevatedSurface `#F7EBCF`  | 14.84:1 | 4.5:1 | Badges                                     |
| primaryText `#17191F`   | selected tint              | 15.56:1 | 4.5:1 | Selected row, variant and scan             |
| primaryText `#17191F`   | primaryAccent `#F5C84C`    | 11.08:1 | 4.5:1 | Scan page, accent badges, switch thumb     |
| primaryText `#17191F`   | secondaryAccent `#E9AC25`  | 8.69:1  | 4.5:1 | Scan page on hover                         |
| primaryText `#17191F`   | error `#D95C5C`            | 4.72:1  | 4.5:1 | Delete (danger) button                     |
| secondaryText `#74716A` | mainBackground `#FFFCF4`   | 4.75:1  | 4.5:1 | Types, labels, section titles              |
| secondaryText `#74716A` | secondarySurface `#FFF7E5` | 4.56:1  | 4.5:1 | Stat labels, placeholder, notes            |
| primaryText `#17191F`   | mainBackground `#FFFCF4`   | 17.14:1 | 3:1   | Focus ring on the base surface             |
| primaryText `#17191F`   | secondarySurface `#FFF7E5` | 16.47:1 | 3:1   | Focus ring on the secondary surface        |
| primaryText `#17191F`   | selected tint              | 15.56:1 | 3:1   | Focus ring on a selected row               |
| secondaryText `#74716A` | mainBackground `#FFFCF4`   | 4.75:1  | 3:1   | Switch track and thumb, off                |

The fixed palette can't make these pairings readable, so the design never uses
them. Each is proven under AA by the test:

| Foreground                | Background                | Ratio  | Needs | Use                               |
| ------------------------- | ------------------------- | ------ | ----- | --------------------------------- |
| secondaryText `#74716A`   | elevatedSurface `#F7EBCF` | 4.11:1 | 4.5:1 | Secondary text on raised surfaces |
| secondaryText `#74716A`   | selected tint             | 4.31:1 | 4.5:1 | Secondary text on the selection   |
| secondaryText `#74716A`   | primaryAccent `#F5C84C`   | 3.07:1 | 4.5:1 | Secondary text on the accent      |
| success `#35A879`         | mainBackground `#FFFCF4`  | 2.91:1 | 4.5:1 | Status colours as text            |
| warning `#D88B32`         | mainBackground `#FFFCF4`  | 2.67:1 | 4.5:1 | Status colours as text            |
| error `#D95C5C`           | mainBackground `#FFFCF4`  | 3.63:1 | 4.5:1 | Status colours as text            |
| secondaryAccent `#E9AC25` | mainBackground `#FFFCF4`  | 1.97:1 | 3:1   | Accent as a focus ring            |

What that means in the panel:

- **Secondary text:** it sits only on the main and secondary surfaces.
  - On the selected tint (a selected row, variant or history scan) it switches
    to primary text.
  - Raised surfaces (badges) carry only primary text.
- **Status colours:** they are never text.
  - A notice's tone is a 3 px bar and an icon; its words stay in primary text
    and say what happened on their own.
  - A confidence band is a dot next to the word High, Medium or Low.
- **Danger button:** primary text on the error colour, 4.72:1. White would be
  3.73:1.
- **Focus ring:** 2 px of primary text. The secondary accent reaches only
  1.97:1 against the background, too faint to show focus.

Colour is never the only signal:

- Each component's colour key sits beside its name and type.
- A switch's state is also the side its thumb is on.
- The pinned row also has a bar along its left edge.
- Overlay badges are dark text on a cream label, keyed by a bar in the
  component's colour, so they read on any page and any component colour.

## Screenshots

`pnpm design:screenshots` builds the extension, drives it through its main
states (asserting each) and writes the pictures to [`screenshots/`](screenshots/).
Add `ATLAS_CORPUS=<slug>` for X-ray on a replayed corpus page.

| File                                           | State                                                                            |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| `01-empty.png`                                 | Before the first scan                                                            |
| `02-loading.png`                               | A Deep scan in progress                                                          |
| `03-list-selected.png`                         | The list at 420 px, a row selected and pinned, thumbnails captured               |
| `04-list-wide.png`                             | The same at 620 px, the mockup's width                                           |
| `05-xray-page.png`                             | X-ray outlines and badges on the synthetic store page                            |
| `06-detail.png`                                | The detail view: thumbnail, name evidence, edit bar, confidence, style, variants |
| `07-history.png`                               | The history of the page                                                          |
| `08-notice.png`                                | The "page reloaded" warning notice over the list                                 |
| `09-xray-corpus-*.png`, `10-list-corpus-*.png` | X-ray and the list on a corpus page                                              |
