import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AtlasStoreProvider, openAtlasStore } from '../../panel/history/atlas-store';
import { tokensStyleSheet } from '../../design/tokens';
import { App } from './App';
import './style.css';

// The design tokens before the first render, so no frame paints without them.
document.adoptedStyleSheets = [...document.adoptedStyleSheets, tokensStyleSheet()];

const container = document.getElementById('root');
if (!container) throw new Error('sidepanel.html is missing #root');

// One store for the panel's lifetime; its database connection closes with the page.
const store = openAtlasStore();

createRoot(container).render(
  <StrictMode>
    <AtlasStoreProvider store={store}>
      <App />
    </AtlasStoreProvider>
  </StrictMode>,
);
