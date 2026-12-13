import { defineConfig } from 'wxt';
import { STORE_ARTIFACT_TEMPLATE, STORE_ICONS } from './scripts/store-manifest';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // The panel spawns the engine as a module worker (`type: 'module'`), so bundle it as one.
  vite: () => ({ worker: { format: 'es' } }),
  // The store package; `pnpm zip` checks the one of package.json's version by this name.
  zip: { artifactTemplate: STORE_ARTIFACT_TEMPLATE },
  manifest: {
    name: 'Component Atlas',
    description: 'Find reusable UI components on any page by grouping repeated DOM structures.',
    // Deliberately minimal: no host permissions and no <all_urls> content script.
    // Pages are reached through activeTab, granted by the toolbar click. The
    // packaged list is checked against scripts/store-manifest.ts by `pnpm zip`.
    permissions: ['activeTab', 'scripting', 'sidePanel'],
    // Rendered from assets/icon.svg by `pnpm icons` into public/, which WXT copies as is.
    icons: STORE_ICONS,
    action: { default_title: 'Open Component Atlas', default_icon: STORE_ICONS },
  },
});
