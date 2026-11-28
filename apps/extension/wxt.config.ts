import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Component Atlas',
    description: 'Find reusable UI components on any page by grouping repeated DOM structures.',
    // Deliberately minimal: no host permissions and no <all_urls> content script.
    // Pages are reached through activeTab, granted by the toolbar click.
    permissions: ['activeTab', 'scripting', 'storage', 'sidePanel'],
    action: { default_title: 'Open Component Atlas' },
  },
});
