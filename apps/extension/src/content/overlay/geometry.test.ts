// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isInsideContainer, movesOnWindowScroll, placeBox, type LayerOrigins } from './geometry';
import { composedParent, createPositioningResolver, type PositionFacts } from './positioning';

/** Layer origins after the window scrolled to (scrollX, scrollY): the document layer moves up and left. */
const originsAt = (scrollX: number, scrollY: number): LayerOrigins => ({
  document: { left: -scrollX, top: -scrollY },
  viewport: { left: 0, top: 0 },
});

describe('placeBox', () => {
  it('puts a flow element in the document layer at its document coordinates', () => {
    // Element at document (100, 900), window scrolled down 600 px: it is at viewport y 300.
    const placement = placeBox({ left: 100, top: 300, width: 200, height: 80 }, 'flow', originsAt(0, 600));

    expect(placement).toEqual({ layer: 'document', x: 100, y: 900, width: 200, height: 80 });
  });

  it('gives a flow element the same placement at any window scroll, so scrolling needs no work', () => {
    const documentY = 900;
    const at = (scrollY: number) =>
      placeBox(
        { left: 100, top: documentY - scrollY, width: 200, height: 80 },
        'flow',
        originsAt(0, scrollY),
      );

    expect(at(0)).toEqual(at(600));
    expect(at(600)).toEqual(at(1234));
  });

  it('puts a fixed element in the viewport layer at its viewport coordinates', () => {
    const placement = placeBox({ left: 0, top: 0, width: 1280, height: 56 }, 'fixed', originsAt(0, 600));

    expect(placement).toEqual({ layer: 'viewport', x: 0, y: 0, width: 1280, height: 56 });
  });

  it('keeps a sticky element in the document layer, where it must be re-measured on window scroll', () => {
    const stuck = placeBox({ left: 0, top: 0, width: 1280, height: 56 }, 'sticky', originsAt(0, 600));

    expect(stuck).toMatchObject({ layer: 'document', y: 600 });
    expect(movesOnWindowScroll('sticky')).toBe(true);
    expect(movesOnWindowScroll('flow')).toBe(false);
    expect(movesOnWindowScroll('fixed')).toBe(false);
  });

  it('subtracts the overlay host’s own offset, e.g. a margin on a positioned <html>', () => {
    const origins: LayerOrigins = { document: { left: 8, top: 16 }, viewport: { left: 0, top: 0 } };

    expect(placeBox({ left: 108, top: 116, width: 10, height: 10 }, 'flow', origins)).toMatchObject({
      x: 100,
      y: 100,
    });
  });
});

/** A tree of fake elements with the given positions, keyed by name; `parent` builds the chain. */
function tree(spec: Record<string, { parent?: string } & Partial<PositionFacts>>) {
  const elements = new Map<string, Element>();
  const parents = new Map<Element, Element | null>();
  const facts = new Map<Element, PositionFacts>();
  for (const [name, { parent, position = 'static', containsFixed = false }] of Object.entries(spec)) {
    const element = document.createElement(name.replace(/\d+$/, '') || 'div');
    elements.set(name, element);
    facts.set(element, { position, containsFixed });
    parents.set(element, parent ? (elements.get(parent) ?? null) : null);
  }
  const classify = createPositioningResolver(
    (element) => facts.get(element) ?? { position: 'static', containsFixed: false },
    (element) => parents.get(element) ?? null,
  );
  return (name: string) => {
    const element = elements.get(name);
    if (!element) throw new Error(name);
    return classify(element);
  };
}

describe('createPositioningResolver', () => {
  const positioningOf = tree({
    html: {},
    body: { parent: 'html' },
    card: { parent: 'body' },
    header: { parent: 'body', position: 'sticky' },
    navlink: { parent: 'header' },
    toolbar: { parent: 'body', position: 'fixed' },
    button: { parent: 'toolbar' },
    stuckinfixed: { parent: 'toolbar', position: 'sticky' },
    carousel: { parent: 'body', containsFixed: true },
    trapped: { parent: 'carousel', position: 'fixed' },
    stickyframe: { parent: 'body', position: 'sticky', containsFixed: true },
    trappedinsticky: { parent: 'stickyframe', position: 'fixed' },
  });

  it('treats ordinary content as flow', () => {
    expect(positioningOf('card')).toBe('flow');
  });

  it('marks sticky elements and everything inside them as sticky', () => {
    expect(positioningOf('header')).toBe('sticky');
    expect(positioningOf('navlink')).toBe('sticky');
  });

  it('marks fixed elements and their content as fixed, sticky children included', () => {
    expect(positioningOf('toolbar')).toBe('fixed');
    expect(positioningOf('button')).toBe('fixed');
    expect(positioningOf('stuckinfixed')).toBe('fixed');
  });

  it('treats a fixed element inside a transformed ancestor as moving with that ancestor', () => {
    expect(positioningOf('trapped')).toBe('flow');
    expect(positioningOf('trappedinsticky')).toBe('sticky');
  });
});

describe('isInsideContainer', () => {
  it('is true for descendants of a scrolled container, across shadow roots, and false otherwise', () => {
    document.body.innerHTML = '<div id="outer"><div id="inner"><x-row></x-row></div></div><p id="away"></p>';
    const row = document.querySelector('x-row');
    const shadowItem = document.createElement('span');
    row?.attachShadow({ mode: 'open' }).append(shadowItem);
    const outer = document.getElementById('outer');
    const inner = document.getElementById('inner');
    const away = document.getElementById('away');
    if (!outer || !inner || !away) throw new Error('fixture');

    expect(isInsideContainer(shadowItem, inner, composedParent)).toBe(true);
    expect(isInsideContainer(shadowItem, outer, composedParent)).toBe(true); // nested scroll containers
    expect(isInsideContainer(away, outer, composedParent)).toBe(false);
    expect(isInsideContainer(inner, inner, composedParent)).toBe(false); // scrolling never moves the container itself
  });
});
