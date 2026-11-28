# Component Atlas

Component Atlas is a local-first developer tool. It scans a web page and finds reusable UI
components (cards, buttons, navs, forms) by grouping repeated DOM structures. It ships as a Chrome
Manifest V3 extension with its UI in the side panel. It has no backend, and it sends no page data
anywhere.

> **Status:** task 1 of 5. This is the scaffold plus a scan round-trip: the panel injects a content
> script, which counts the page's elements and reports back over a typed, validated channel.
> Extraction, detection and highlighting come in tasks 2–5.

## Architecture

```
 toolbar click ──▶ background (service worker, stateless)
                    └─ action.onClicked → sidePanel.open()   ← also grants activeTab

 side panel (React)                               page (content script, injected on demand)
 ├─ injectScanner()  ── scripting.executeScript ─▶ scan.content.ts
 └─ scanTab() ── chrome.tabs.connect port ──────▶ handleOperation(scanOperation, scanPage)
      callOperation(scanOperation)  ◀── scan.progress / scan.done / scan.error ──┘
```

- **Operations** are the unit of messaging. `defineOperation()` in `packages/schema` declares one
  request → progress\* → result | error exchange, and produces the Zod schemas for both directions.
  The error codes are typed: every operation has `cancelled` and `internal`, and adds its own.
- **The messaging layer** (`packages/messaging`) runs operations over any `Transport`.
  `callOperation` is the caller side: progress callback, `AbortSignal` cancellation, typed
  `OperationError`. `handleOperation` is the handler side: abort on cancel or disconnect, and
  unexpected throws mapped to `internal`. Both validate every message they send and receive.
  Malformed messages go to a protocol-error reporter; they're never silently dropped.
- **Transports** adapt real channels. Today: `chromePortTransport` (extension) and
  `createMemoryTransportPair` (tests). The later Worker RPC and highlight commands need one more
  adapter and a new `defineOperation`, not a new protocol.
- **Permissions** are only `activeTab`, `scripting`, `storage` and `sidePanel`: no host
  permissions, and no content script in the manifest. The toolbar click grants `activeTab` for
  the current tab, and the grant is lost when the tab navigates to another origin. Browser pages,
  the Chrome Web Store and other extensions' pages can never be scanned. Why the panel isn't opened
  with `openPanelOnActionClick`: see the [`activeTab` spike](docs/spikes/active-tab.md).

## Packages

| Path                 | Role                                                                                                 | May use the DOM? |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ---------------- |
| `packages/schema`    | Shared types and Zod schemas: `defineOperation`, `scanOperation` (later also `NodeRecord`)           | no               |
| `packages/messaging` | Runs operations over a `Transport`: `callOperation`, `handleOperation`, `OperationError`             | no (worker-safe) |
| `packages/extractor` | _stub_: DOM → `NodeRecord` extraction, runs in the content script (task 2)                           | yes              |
| `packages/engine`    | _stub_: detection engine, runs in a Web Worker spawned by the panel                                  | **never**        |
| `apps/extension`     | WXT + React MV3 extension: `src/entrypoints`, `src/panel`, `src/content`, `src/messaging` (adapters) | yes              |
| `tools/capture`      | _stub_: fixture capture                                                                              | —                |
| `tools/eval`         | _stub_: detection evaluation                                                                         | —                |

Boundary rules, enforced by tooling:

- Packages import each other only through their root (`@component-atlas/<name>`), never
  `…/src/…`. ESLint's `no-restricted-imports` enforces this.
- Each package's `tsconfig.json` sets its own `lib`. `engine` and `messaging` get `WebWorker`
  (no DOM), and `schema` gets plain ES2022, so DOM use in those packages is a type error. All
  packages extend `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`).

## Develop

Requires Node 22 (`.nvmrc`) and pnpm 12 (`corepack enable` picks up `packageManager`).

```bash
pnpm install
```

```bash
pnpm --filter @component-atlas/extension exec playwright install chromium
```

| Command                                        | What it does                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm build`                                   | Builds the extension into `apps/extension/.output/chrome-mv3`               |
| `pnpm typecheck`                               | `tsc` for every package                                                     |
| `pnpm lint`                                    | ESLint (typescript-eslint `strictTypeChecked`) + Prettier check             |
| `pnpm format`                                  | Prettier write                                                              |
| `pnpm test`                                    | Vitest unit tests, then the Playwright smoke tests (run `pnpm build` first) |
| `pnpm --filter @component-atlas/extension dev` | WXT dev mode with live reload                                               |

Done means `pnpm install`, `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass.

### Tests

- **Unit tests (Vitest)** sit next to the code as `*.test.ts`. They cover the operation wire
  format and its derived types, the messaging layer's behaviour (progress, typed errors,
  cancellation, disconnects, protocol errors), element counting with shadow roots (happy-dom), and
  how restricted pages are classified.
- **Smoke tests (Playwright)** live in `apps/extension/e2e`. They launch Playwright's Chromium with
  the unpacked build in a persistent profile. Branded Chrome ignores `--load-extension`, so
  Playwright's Chromium is needed. A toolbar click is simulated with CDP
  `Extensions.triggerAction`, so the tests use the real `activeTab` grant. Playwright can't drive
  the side panel, so the tests open `sidepanel.html?tabId=…` in a normal tab.

### Load the extension by hand

1. Run `pnpm build`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose
   `apps/extension/.output/chrome-mv3`.
3. Open a normal web page and click the Component Atlas toolbar icon. The side panel opens.
4. Click **Scan page**. You'll see something like "3,412 elements in 18 ms".

## Tooling notes

- Dependency versions are pinned exactly.
- TypeScript is pinned to **6.0.3**, not 7.x. typescript-eslint supports only TypeScript
  `<6.1`, and the TypeScript 7 (native) package doesn't ship the compiler API it needs.
