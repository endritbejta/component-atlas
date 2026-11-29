// @vitest-environment happy-dom
import { openShadowRootsOnly, structuralHash } from '@component-atlas/extractor';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RegistryBuilder,
  type ElementRegistry,
  type RegistryHost,
  type ScannedPage,
} from './element-registry';
import { watchPageChanges } from './page-changes';

const host: RegistryHost = {
  resolveShadowRoot: openShadowRootsOnly,
  structuralHash: (element) => structuralHash(element, { resolveShadowRoot: openShadowRootsOnly }),
};

/** Scans the current document the way the extractor orders it: pre-order, shadow tree before light children. */
function scanDocument(): ScannedPage & { idOf: (element: Element | null) => number } {
  const page = {
    nodes: [] as { parent: number; tag: string }[],
    elements: [] as Element[],
    hashes: [] as number[],
  };
  const visit = (element: Element, parent: number) => {
    const id = page.elements.length;
    page.nodes.push({ parent, tag: element.localName });
    page.elements.push(element);
    page.hashes.push(host.structuralHash(element));
    for (const child of element.shadowRoot?.children ?? []) visit(child, id);
    for (const child of element.children) {
      if (child.localName !== 'head') visit(child, id);
    }
  };
  visit(document.documentElement, -1);
  return {
    ...page,
    idOf: (element) => {
      const id = element ? page.elements.indexOf(element) : -1;
      if (id < 0) throw new Error('Element was not scanned.');
      return id;
    },
  };
}

function buildRegistry(page: ScannedPage): ElementRegistry {
  return new RegistryBuilder('scan-1', document, host, page).build();
}

const CARD = '<article class="card"><h3>Title</h3><p>Price</p></article>';

beforeEach(() => {
  document.body.innerHTML = `<main><section id="grid">${CARD.repeat(3)}</section></main>`;
});

describe('ElementRegistry.resolve', () => {
  it('returns the scanned element while it is still on the page', () => {
    const page = scanDocument();
    const second = document.querySelectorAll('article')[1] ?? null;

    expect(buildRegistry(page).resolve(page.idOf(second))).toBe(second);
  });

  it('finds an element that was re-rendered with the same structure, through its stored selector', () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const id = page.idOf(document.querySelectorAll('article')[2] ?? null);

    const grid = document.getElementById('grid');
    if (!grid) throw new Error('fixture');
    grid.innerHTML = CARD.replace('Title', 'Fresh title').repeat(3); // a framework re-render

    const resolved = registry.resolve(id);
    expect(resolved).toBe(document.querySelectorAll('article')[2]);
    expect(resolved?.isConnected).toBe(true);
  });

  it('re-resolves from <html> down when the whole page body was replaced', () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const id = page.idOf(document.querySelectorAll('article')[1] ?? null);

    document.body.innerHTML = `<main><section id="grid">${CARD.repeat(3)}</section></main>`;

    expect(registry.resolve(id)).toBe(document.querySelectorAll('article')[1]);
  });

  it('returns null when the element at the stored position has a different structure', () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const id = page.idOf(document.querySelectorAll('article')[0] ?? null);

    const grid = document.getElementById('grid');
    if (!grid) throw new Error('fixture');
    grid.innerHTML = '<article class="card"><h3>Title</h3><p>Price</p><button>Buy</button></article>';

    expect(registry.resolve(id)).toBeNull();
  });

  it('returns null when the element was removed and nothing took its place', () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const last = document.querySelectorAll('article')[2] ?? null;
    const id = page.idOf(last);

    last?.remove();

    expect(registry.resolve(id)).toBeNull();
  });

  it('does not let another element of the same structure stand in at a different position', () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const last = document.querySelectorAll('article')[2] ?? null;
    const id = page.idOf(last);

    // The list shrinks: card 3 is gone, and nothing else is now its parent's third child.
    document.querySelectorAll('article')[0]?.remove();
    last?.remove();

    expect(registry.resolve(id)).toBeNull();
  });

  it('steps into shadow roots, which a CSS selector cannot reach', () => {
    document.body.innerHTML = '<x-list></x-list>';
    const shadow = document.querySelector('x-list')?.attachShadow({ mode: 'open' });
    if (!shadow) throw new Error('fixture');
    shadow.innerHTML = CARD.repeat(2);
    const page = scanDocument();
    const registry = buildRegistry(page);
    const id = page.idOf(shadow.children[1] ?? null);

    shadow.innerHTML = CARD.repeat(2);

    expect(registry.resolve(id)).toBe(shadow.children[1]);
  });

  it('returns null for ids the scan never had', () => {
    const registry = buildRegistry(scanDocument());

    expect(registry.resolve(-1)).toBeNull();
    expect(registry.resolve(registry.size)).toBeNull();
    expect(registry.resolve(1.5)).toBeNull();
  });
});

describe('watchPageChanges', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports the share of scanned nodes changed or removed, once per burst', async () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const onChange = vi.fn();
    const stop = watchPageChanges(registry, onChange, { isOwnNode: () => false, reportAfterMs: 100 });

    const [first, , third] = document.querySelectorAll('article');
    first?.setAttribute('data-state', 'hover'); // 1 node touched
    third?.remove(); // the card and its 2 children are gone; the section's children changed
    await vi.advanceTimersByTimeAsync(100);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ mutatedNodes: 5, mutatedRatio: 5 / registry.size });
    stop();
  });

  it('ignores the extension’s own nodes being added', async () => {
    const page = scanDocument();
    const registry = buildRegistry(page);
    const onChange = vi.fn();
    const overlayHost = document.createElement('component-atlas-overlay');
    const stop = watchPageChanges(registry, onChange, {
      isOwnNode: (node) => node === overlayHost,
      reportAfterMs: 100,
    });

    document.documentElement.append(overlayHost);
    await vi.advanceTimersByTimeAsync(100);

    expect(onChange).not.toHaveBeenCalled();
    stop();
  });
});
