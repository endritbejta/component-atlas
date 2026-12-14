import type { NodeRecord } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { resolveSettings } from '../config';
import { PLAIN_STYLE, buildSnapshot, el, times } from '../testing/snapshot-builder';
import { NAMING_RULES, categoryOf, nameSubject } from './rules';
import type { ContentFacts, NamingSubject } from './subject';
import { meaningfulWords } from './words';

const NO_CONTENT: ContentFacts = {
  images: 0,
  roundImages: 0,
  icons: 0,
  wideGraphics: 0,
  texts: 0,
  headings: 0,
  prices: 0,
  paragraphs: 0,
  links: 0,
  controls: 0,
  inputs: 0,
  productCtas: 0,
  figures: 0,
  searchInputs: 0,
};

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: 1,
  parent: 0,
  depth: 1,
  tag: 'div',
  role: null,
  classes: [],
  attrs: {},
  rect: [300, 900, 200, 120],
  text: { kind: 'none', len: 0 },
  leaf: null,
  style: PLAIN_STYLE,
  scope: [],
  ...overrides,
});

const subject = (
  overrides: Omit<Partial<NamingSubject>, 'root' | 'content'> & {
    root?: Partial<NodeRecord>;
    content?: Partial<ContentFacts>;
  } = {},
): NamingSubject => ({
  classTokens: [],
  testIds: { shared: [], commonWords: [] },
  atomic: null,
  landmark: false,
  context: null,
  instanceCount: 3,
  childCount: 2,
  text: null,
  page: { width: 1440, height: 4000, viewportHeight: 900 },
  ...overrides,
  root: node(overrides.root),
  content: { ...NO_CONTENT, ...overrides.content },
});

const named = (s: NamingSubject) => {
  const { name, category, rule, strength } = nameSubject(s);
  return { name, category, rule, strength };
};

describe('naming rules, one at a time', () => {
  it('rule 2: a custom element’s tag is its name', () => {
    expect(named(subject({ root: { tag: 'product-card' } }))).toEqual({
      name: 'ProductCard',
      category: 'card',
      rule: 'custom-element',
      strength: 'strong',
    });
  });

  it.each([
    ['banner', {}, 'Header', 'layout'],
    ['contentinfo', {}, 'Footer', 'layout'],
    ['complementary', {}, 'Sidebar', 'layout'],
    ['dialog', {}, 'Modal', 'other'],
    ['tablist', {}, 'Tabs', 'navigation'],
    ['tab', {}, 'Tab', 'navigation'],
    ['navigation', {}, 'Navigation', 'navigation'],
    ['navigation', { 'aria-label': 'Breadcrumb' }, 'Breadcrumb', 'navigation'],
    ['navigation', { 'aria-label': 'Pagination' }, 'Pagination', 'navigation'],
    ['button', {}, 'Button', 'control'],
    ['checkbox', {}, 'Checkbox', 'form'],
    ['combobox', {}, 'Select', 'form'],
  ] as const)('rule 3: role %s %j is %s', (role, attrs, name, category) => {
    expect(named(subject({ root: { role, attrs } }))).toMatchObject({ name, category, rule: 'aria' });
  });

  it('rule 3: an icon-only button or link is an IconButton, a boxed link a Button, a plain link nothing', () => {
    expect(named(subject({ root: { tag: 'a', role: 'link' }, atomic: 'icon-control' })).name).toBe(
      'IconButton',
    );
    expect(named(subject({ root: { tag: 'a', role: 'link' }, atomic: 'control' })).name).toBe('Button');
    expect(named(subject({ root: { tag: 'a', role: 'link' } })).rule).not.toBe('aria');
  });

  it('rule 3: a button its author names as another kind of component is that kind, not a Button', () => {
    const button = { tag: 'button', role: 'button' };
    expect(named(subject({ root: button, atomic: 'control', classTokens: ['nav-item'] }))).toMatchObject({
      name: 'NavItem',
      rule: 'class',
    });
    expect(
      named(subject({ root: { tag: 'a', role: 'link' }, atomic: 'control', classTokens: ['pill'] })).name,
    ).toBe('Pill');
    expect(named(subject({ root: button, atomic: 'control', classTokens: ['customer-card'] })).name).toBe(
      'CustomerCard',
    );
  });

  it('rule 3: a class naming a control, or nothing the vocabulary knows, leaves the role to name it', () => {
    const button = { tag: 'button', role: 'button' };
    expect(named(subject({ root: button, atomic: 'control', classTokens: ['btn'] }))).toMatchObject({
      name: 'Button',
      rule: 'aria',
    });
    expect(named(subject({ root: button, atomic: 'control', classTokens: ['zorbit'] })).rule).toBe('aria');
    expect(
      named(
        subject({ root: { tag: 'a', role: 'link' }, atomic: 'icon-control', classTokens: ['icon-button'] }),
      ).name,
    ).toBe('IconButton');
    // A plain link is not drawn as a control: the role never named it, so nothing changes there.
    expect(named(subject({ root: { tag: 'a', role: 'link' }, classTokens: ['nav-item'] })).name).toBe(
      'NavItem',
    );
  });

  it('rule 3: a boxed link around a heading is a card the content rule names, not a Button', () => {
    const cardLink = subject({
      root: { tag: 'a', role: 'link', style: { ...PLAIN_STYLE, boxShadow: true } },
      atomic: 'control',
      content: { headings: 1, paragraphs: 1 },
    });
    expect(named(cardLink)).toMatchObject({ name: 'Card', rule: 'content' });
  });

  it('rule 3: a navigation with no telling label is named by where it sits', () => {
    const nav = { tag: 'nav', role: 'navigation' };
    const once = { instanceCount: 1, landmark: true };
    expect(named(subject({ ...once, root: { ...nav, rect: [0, 100, 280, 1500] } }))).toMatchObject({
      name: 'Sidebar',
      category: 'navigation',
    });
    expect(named(subject({ ...once, root: { ...nav, rect: [0, 0, 1440, 64] } })).name).toBe('Navbar');
    expect(named(subject({ ...once, root: { ...nav, rect: [400, 900, 600, 40] } })).name).toBe('Navigation');
    // Several instances are a repeated nav, not a slot of the page layout.
    expect(named(subject({ landmark: true, root: { ...nav, rect: [0, 100, 280, 1500] } })).name).toBe(
      'Navigation',
    );
  });

  it('rule 3: a class saying which part of the page it is names a generic landmark over its role', () => {
    const nav = { tag: 'nav', role: 'navigation', rect: [400, 900, 600, 40] as NodeRecord['rect'] };
    expect(
      named(subject({ landmark: true, root: nav, classTokens: ['navbar', 'navbar-expand'] })),
    ).toMatchObject({ name: 'Navbar', rule: 'class' });
    const region = { tag: 'section', role: 'region', attrs: { 'aria-label': 'Offers' } };
    expect(named(subject({ landmark: true, root: region, classTokens: ['promo-banner'] }))).toMatchObject({
      name: 'PromoBanner',
      rule: 'class',
    });
  });

  it('rule 3: the token naming the landmark kind wins over other class words and a shared test id', () => {
    const nav = { tag: 'nav', role: 'navigation', rect: [400, 900, 600, 40] as NodeRecord['rect'] };
    const kind = named(
      subject({
        landmark: true,
        root: nav,
        classTokens: ['card', 'navbar'],
        testIds: { shared: ['level1-navigation-container'], commonWords: [] },
      }),
    );
    expect(kind).toMatchObject({ name: 'Navbar', rule: 'class', strength: 'strong' });
  });

  it('rule 3: a class only repeating the role, or naming no part of the page, leaves the role noun', () => {
    const nav = { tag: 'nav', role: 'navigation', rect: [400, 900, 600, 40] as NodeRecord['rect'] };
    for (const classTokens of [['main-nav'], ['site-navigation'], ['docs-pill-row'], ['nav-item']])
      expect(named(subject({ landmark: true, root: nav, classTokens }))).toMatchObject({
        name: 'Navigation',
        rule: 'aria',
      });
    // A specific role keeps its noun whatever the class says.
    const footer = { tag: 'footer', role: 'contentinfo' };
    expect(named(subject({ landmark: true, root: footer, classTokens: ['navbar'] })).name).toBe('Footer');
  });

  it('rule 3: an unnamed form is no landmark, so the role does not name it', () => {
    expect(named(subject({ root: { tag: 'form', role: 'form' } })).rule).not.toBe('aria');
    expect(named(subject({ root: { tag: 'form', role: 'form' }, landmark: true })).name).toBe('Form');
  });

  it.each([
    [{ prices: 1, images: 1, headings: 1 }, {}, 'ProductCard', 'card'],
    [{ prices: 1, productCtas: 1 }, {}, 'ProductCard', 'card'],
    [{ images: 1, headings: 1, paragraphs: 1 }, {}, 'ArticleCard', 'card'],
    [{ images: 1, roundImages: 1, links: 1 }, {}, 'UserCard', 'card'],
    [{ inputs: 1, searchInputs: 1 }, { tag: 'form' }, 'SearchForm', 'form'],
    [{ inputs: 1, controls: 1 }, {}, 'InputGroup', 'form'],
    [{ prices: 1 }, { text: { kind: 'price', len: 5 } }, 'Price', 'indicator'],
    [{ headings: 1 }, { style: { ...PLAIN_STYLE, boxShadow: true } }, 'Card', 'card'],
    [
      { figures: 1, texts: 2, headings: 1 },
      { style: { ...PLAIN_STYLE, boxShadow: true } },
      'StatCard',
      'card',
    ],
  ] as const)('rule 4: content %j gives %s', (content, root, name, category) => {
    expect(named(subject({ content, root }))).toMatchObject({ name, category, rule: 'content' });
  });

  it('rule 4: a stat card shows one figure beside words; a picture, a price or more figures make it something else', () => {
    const boxed = { style: { ...PLAIN_STYLE, boxShadow: true } };
    const stat = { figures: 1, texts: 2 };
    expect(named(subject({ root: boxed, content: stat })).name).toBe('StatCard');
    expect(named(subject({ root: boxed, content: { ...stat, images: 1 } })).name).not.toBe('StatCard');
    expect(named(subject({ root: boxed, content: { ...stat, figures: 3 } })).name).not.toBe('StatCard');
    expect(named(subject({ root: boxed, content: { figures: 1, texts: 1 } })).name).not.toBe('StatCard');
    expect(named(subject({ content: stat })).name).not.toBe('StatCard');
  });

  it('names a unit its author declares by the declared noun, ahead of the content rule', () => {
    expect(named(subject({ atomic: 'badge', root: { classes: ['MetaDataTagStyled'] } }))).toMatchObject({
      name: 'Tag',
      category: 'indicator',
    });
    expect(named(subject({ atomic: 'icon-control', root: { classes: ['MuiCheckbox-root'] } }))).toMatchObject(
      {
        name: 'Checkbox',
        category: 'form',
      },
    );
    // The roles still come first: a button with a `btn-close` class is an IconButton by its content.
    expect(
      named(subject({ atomic: 'icon-control', root: { role: 'button', classes: ['btn-close'] } })).name,
    ).toBe('IconButton');
  });

  it('rule 4: atomic kinds name ratings and badges', () => {
    expect(named(subject({ atomic: 'rating' })).name).toBe('Rating');
    expect(named(subject({ atomic: 'badge' })).name).toBe('Badge');
    expect(named(subject({ atomic: 'dot-indicator' }))).toMatchObject({
      name: 'DotIndicator',
      category: 'indicator',
    });
  });

  it('a test id the instances share names the component after the role and content rules', () => {
    expect(named(subject({ testIds: { shared: ['product-tile'], commonWords: [] } }))).toMatchObject({
      name: 'ProductTile',
      rule: 'test-id',
      strength: 'strong',
    });
    const footer = { root: { role: 'contentinfo' }, testIds: { shared: ['main-footer'], commonWords: [] } };
    expect(named(subject(footer)).name).toBe('Footer');
  });

  it('per-instance test ids name the component by their common words, weakly and after the class rules', () => {
    const perInstance = { testIds: { shared: [], commonWords: ['filter', 'option'] } };
    expect(named(subject(perInstance))).toMatchObject({
      name: 'FilterOption',
      rule: 'test-id',
      strength: 'weak',
    });
    expect(named(subject({ ...perInstance, classTokens: ['radio-option'] }))).toMatchObject({
      name: 'RadioOption',
      rule: 'class',
    });
  });

  it('rule 5: a class token with a component word names it in the author’s words; the shortest wins', () => {
    expect(named(subject({ classTokens: ['badge', 'navbar-badge'] }))).toMatchObject({
      name: 'Badge',
      category: 'indicator',
      rule: 'class',
    });
    expect(named(subject({ classTokens: ['nav-item'] }))).toMatchObject({
      name: 'NavItem',
      category: 'navigation',
    });
    expect(named(subject({ classTokens: ['btn'] })).name).toBe('Button');
    expect(named(subject({ classTokens: ['changelogitem'] })).name).toBe('ChangelogItem');
  });

  it('rule 5: among tokens of as many words, the one with less scaffolding names the component', () => {
    expect(named(subject({ classTokens: ['collapse__header-wrapper', 'sidebar-item'] })).name).toBe(
      'SidebarItem',
    );
    // Without scaffolding on either side, the alphabetical order still decides.
    expect(named(subject({ classTokens: ['tab-item', 'menu-item'] })).name).toBe('MenuItem');
  });

  it('skips tokens that are only scaffolding: a CSS-module root, a wrapper', () => {
    expect(named(subject({ classTokens: ['root', 'inner-wrapper'] })).rule).toBe('structure');
  });

  it('names a link or list item by the landmark around it', () => {
    const link = { tag: 'a', role: 'link' };
    expect(named(subject({ root: link, context: 'contentinfo' }))).toMatchObject({
      name: 'FooterLink',
      rule: 'context',
    });
    expect(named(subject({ root: { tag: 'li', role: 'listitem' }, context: 'navigation' })).name).toBe(
      'NavItem',
    );
    expect(
      named(subject({ root: { tag: 'li', role: 'listitem' }, context: 'navigation', content: { links: 1 } }))
        .name,
    ).toBe('NavLink');
  });

  it('falls back to any other author token as a weak name', () => {
    expect(named(subject({ classTokens: ['athing'] }))).toMatchObject({
      name: 'Athing',
      rule: 'class-name',
      strength: 'weak',
    });
  });

  it('rule 6: geometry finds a header, a footer, a sidebar and a chip', () => {
    const once = { instanceCount: 1 };
    expect(named(subject({ ...once, root: { rect: [0, 0, 1440, 80] } })).name).toBe('Header');
    expect(named(subject({ ...once, root: { rect: [0, 3800, 1440, 200] } })).name).toBe('Footer');
    expect(named(subject({ ...once, root: { rect: [0, 100, 280, 1500] } })).name).toBe('Sidebar');
    const chip = { rect: [10, 500, 80, 28] as NodeRecord['rect'], text: { kind: 'short' as const, len: 4 } };
    expect(named(subject({ root: { ...chip, style: { ...PLAIN_STYLE, borderRadius: 'pill' } } })).name).toBe(
      'Chip',
    );
  });

  it('rule 7: the tag names what nothing else does, and an unknown tag is a Block', () => {
    expect(named(subject({ root: { tag: 'tr' } }))).toEqual({
      name: 'TableRow',
      category: 'list-item',
      rule: 'structure',
      strength: 'fallback',
    });
    expect(named(subject({ root: { tag: 'div' } })).name).toBe('Block');
  });

  it('rule 3: a table row is a TableRow, before any class', () => {
    expect(named(subject({ root: { tag: 'tr', role: 'row' }, classTokens: ['data-row'] })).name).toBe(
      'TableRow',
    );
  });

  it('rule 4: a list item or link showing one wide graphic and no text is a Logo', () => {
    const wordmark = { images: 1, wideGraphics: 1 };
    expect(named(subject({ root: { tag: 'li', role: 'listitem' }, content: wordmark }))).toEqual({
      name: 'Logo',
      category: 'media',
      rule: 'content',
      strength: 'strong',
    });
    expect(
      named(subject({ root: { tag: 'a', role: 'link' }, content: { icons: 1, wideGraphics: 1 } })).name,
    ).toBe('Logo');
    // A square icon, a captioned logo or a wide graphic in a plain box (a chart) is not one.
    expect(named(subject({ root: { tag: 'li', role: 'listitem' }, content: { images: 1 } })).name).not.toBe(
      'Logo',
    );
    expect(
      named(subject({ root: { tag: 'li', role: 'listitem' }, content: { ...wordmark, texts: 1 } })).name,
    ).not.toBe('Logo');
    expect(named(subject({ root: { tag: 'div' }, content: wordmark })).name).not.toBe('Logo');
  });

  it('qualifies a class token that is only a generic head by its landmark', () => {
    expect(
      named(subject({ root: { tag: 'li', role: 'listitem' }, classTokens: ['item'], context: 'navigation' })),
    ).toEqual({
      name: 'NavItem',
      category: 'list-item',
      rule: 'class',
      strength: 'strong',
    });
    // A token with a word of its own keeps it.
    expect(
      named(
        subject({ root: { tag: 'li', role: 'listitem' }, classTokens: ['menu-item'], context: 'navigation' }),
      ).name,
    ).toBe('MenuItem');
  });

  it('names a footer link by the footer before its classes and test ids', () => {
    const link = { tag: 'li', role: 'listitem' };
    const inFooter = subject({
      root: link,
      classTokens: ['section-item'],
      testIds: { shared: ['footer-panel-link-returns'], commonWords: [] },
      context: 'contentinfo',
      content: { links: 1 },
    });
    expect(named(inFooter)).toEqual({
      name: 'FooterLink',
      category: 'navigation',
      rule: 'context',
      strength: 'weak',
    });
    // In other landmarks the classes still come first.
    expect(
      named(
        subject({ root: link, classTokens: ['section-item'], context: 'navigation', content: { links: 1 } }),
      ).name,
    ).toBe('SectionItem');
  });

  describe('text: the label the instances agree on', () => {
    const agreed = (phrase: string, kind: 'control' | 'landmark' | 'block' = 'control') => ({
      phrase,
      source: 'text' as const,
      agreeing: 3,
      instances: 3,
      kind,
    });

    it('names a control by its label plus its head noun, ahead of the role noun', () => {
      expect(named(subject({ root: { tag: 'button', role: 'button' }, text: agreed('add to bag') }))).toEqual(
        {
          name: 'AddToCartButton',
          category: 'control',
          rule: 'text',
          strength: 'strong',
        },
      );
      expect(named(subject({ root: { tag: 'a', role: 'link' }, text: agreed('learn more') })).name).toBe(
        'LearnMoreLink',
      );
      // A link drawn as a button is a button, as the ARIA rule says.
      expect(
        named(subject({ root: { tag: 'a', role: 'link' }, atomic: 'control', text: agreed('sign up') })).name,
      ).toBe('SignUpButton');
      expect(named(subject({ root: { tag: 'button', role: 'tab' }, text: agreed('pricing') })).name).toBe(
        'PricingTab',
      );
    });

    it('does not repeat the head noun the label already ends with', () => {
      expect(named(subject({ root: { tag: 'button', role: 'button' }, text: agreed('search') })).name).toBe(
        'SearchButton',
      );
      expect(
        named(subject({ root: { tag: 'button', role: 'button' }, text: agreed('next button') })).name,
      ).toBe('NextButton');
    });

    it('names a labelled landmark: a nav by its label, a whole name as it stands', () => {
      const nav = { tag: 'nav', role: 'navigation' };
      expect(
        named(subject({ root: nav, landmark: true, text: agreed('related', 'landmark') })),
      ).toMatchObject({
        name: 'RelatedNav',
        category: 'navigation',
      });
      expect(
        named(subject({ root: nav, landmark: true, text: agreed('footer navigation', 'landmark') })).name,
      ).toBe('FooterNavigation');
      const aside = { tag: 'aside', role: 'complementary' };
      expect(
        named(subject({ root: aside, landmark: true, text: agreed('on this page', 'landmark') })),
      ).toMatchObject({ name: 'TableOfContents', category: 'navigation' });
    });

    it('names a block by its aria-label only when that qualifies a component noun', () => {
      const card = { tag: 'div', role: null };
      expect(named(subject({ root: card, text: agreed('shopping tile', 'block') }))).toMatchObject({
        name: 'ShoppingTile',
        category: 'card',
        rule: 'text',
      });
      // A bare noun says less than the content signature; a label without one names nothing.
      const product = subject({
        root: card,
        text: agreed('product', 'block'),
        content: { images: 1, headings: 1, prices: 1 },
      });
      expect(named(product)).toMatchObject({ name: 'ProductCard', rule: 'content' });
      expect(named(subject({ root: card, text: agreed('card link', 'block') })).rule).not.toBe('text');
    });

    it('reads nothing from a label that only ranks the landmark, so its placement names it', () => {
      const sidebar = {
        root: { tag: 'nav', role: 'navigation', rect: [0, 100, 280, 1500] as NodeRecord['rect'] },
        landmark: true,
        instanceCount: 1,
      };
      expect(named(subject({ ...sidebar, text: agreed('main', 'landmark') }))).toMatchObject({
        name: 'Sidebar',
        rule: 'aria',
      });
      expect(named(subject({ ...sidebar, text: agreed('primary navigation', 'landmark') })).name).toBe(
        'Sidebar',
      );
    });

    it('leaves breadcrumb and pagination navs to their ARIA names', () => {
      const nav = { tag: 'nav', role: 'navigation', attrs: { 'aria-label': 'Breadcrumb' } };
      expect(named(subject({ root: nav, landmark: true, text: agreed('breadcrumb', 'landmark') })).name).toBe(
        'Breadcrumb',
      );
    });

    it('steps aside for a label no language reads or that reads like a sentence', () => {
      const button = { tag: 'button', role: 'button' };
      expect(named(subject({ root: button, text: agreed('カートに入れる') })).name).toBe('Button');
      expect(named(subject({ root: button, text: agreed('read the full story about sonos') })).name).toBe(
        'Button',
      );
    });
  });

  it('reports the answering rule’s position, which collisions rank by', () => {
    expect(nameSubject(subject({ root: { tag: 'site-nav' } })).order).toBe(0);
    expect(nameSubject(subject({ root: { tag: 'div' } })).order).toBe(NAMING_RULES.length - 1);
  });

  it('runs in order: the first rule that answers wins', () => {
    // A custom element beats the role, the role beats the class, the class beats the fallback.
    expect(named(subject({ root: { tag: 'site-nav', role: 'navigation' } })).name).toBe('SiteNav');
    expect(named(subject({ root: { role: 'tab' }, classTokens: ['card'] })).name).toBe('Tab');
    expect(named(subject({ root: { tag: 'li', role: 'listitem' }, classTokens: ['card'] })).name).toBe(
      'Card',
    );
  });
});

describe('categoryOf', () => {
  it('takes the last vocabulary word, past generic heads', () => {
    expect(categoryOf(['product', 'card'])).toBe('card');
    expect(categoryOf(['nav', 'item'])).toBe('navigation');
    expect(categoryOf(['item'])).toBe('list-item');
    expect(categoryOf(['changelog'])).toBe('other');
  });
});

describe('meaningfulWords', () => {
  it('splits compounds at known words and drops scaffolding', () => {
    expect(meaningfulWords('changelogitem')).toEqual(['changelog', 'item']);
    expect(meaningfulWords('ui-sortable-handle')).toEqual(['ui', 'sortable', 'handle']);
    expect(meaningfulWords('MainNavigationItemStyled')).toEqual(['main', 'navigation', 'item']);
    expect(meaningfulWords('inner-wrapper')).toEqual([]);
  });
});

describe('naming in the analysis', () => {
  it('names a product grid end to end, with the category and the evidence', () => {
    const card = el(
      'article',
      { role: 'article', style: { boxShadow: true } },
      el('img', { role: 'img', rect: [0, 0, 200, 200] }),
      el('h3', { role: 'heading', text: 'Title' }),
      el('span', { text: { kind: 'price', len: 5, sample: '$9.99' } }),
      el('button', { role: 'button', text: 'Add to cart', style: { backgroundColor: 'rgb(0, 0, 0)' } }),
    );
    const { components } = analyzeSnapshot(buildSnapshot(el('body', {}, ...times(3, card))));
    const product = components.find((c) => c.tag === 'article');
    expect(product).toMatchObject({
      name: 'ProductCard',
      category: 'card',
      nameEvidence: { rule: 'content', strength: 'strong', qualifier: null },
    });
    expect(product?.nameEvidence.signal).toContain('call to action');
    expect(product?.confidence.inputs.semantic).toBe(1);
    // The three cards' buttons agree on their label: the call to action names them.
    expect(components.find((c) => c.tag === 'button')).toMatchObject({
      name: 'AddToCartButton',
      nameEvidence: { rule: 'text', signal: 'text "add to cart" on 3 of 3' },
    });
  });

  it('names controls by the label all instances show, but never by each instance’s own text', () => {
    const story = (headline: string) =>
      el('li', { role: 'listitem' }, el('a', { role: 'link', classes: ['headline'], text: headline }));
    const share = el(
      'button',
      { role: 'button', attrs: { 'aria-label': 'Copy link' } },
      el('svg', { leaf: 'svg' }),
    );
    const { components } = analyzeSnapshot(
      buildSnapshot(
        el(
          'body',
          {},
          el('ul', {}, story('Sonos adds widgets'), story('Apple ships iOS'), story('Valve opens store')),
          ...times(3, share),
        ),
      ),
    );
    const names = components.map((c) => c.name);
    expect(names).toContain('CopyLinkButton');
    expect(names.some((name) => /Sonos|Apple|Valve/.test(name))).toBe(false);
  });

  it('needs textNameConsensus of the instances to agree (EngineSettings)', () => {
    const link = (text: string) => el('a', { role: 'link', text });
    const page = buildSnapshot(el('body', {}, ...times(4, link('Learn more')), link('Learn more about AI')));
    const nameAt = (textNameConsensus: number) =>
      analyzeSnapshot(page, { settings: resolveSettings({ textNameConsensus }) }).components.map(
        (c) => c.name,
      );
    expect(nameAt(0.8)).toContain('LearnMoreLink');
    expect(nameAt(1)).not.toContain('LearnMoreLink');
  });

  it('is stable across rescans: the same snapshot gets the same names', () => {
    const page = el('body', {}, ...times(4, el('a', { role: 'link', text: 'Learn more' })));
    const first = analyzeSnapshot(buildSnapshot(page)).components.map((c) => c.name);
    expect(analyzeSnapshot(buildSnapshot(page)).components.map((c) => c.name)).toEqual(first);
    expect(first).toContain('LearnMoreLink');
  });

  describe('test ids on a page', () => {
    const tile = (testId: string) =>
      el(
        'div',
        { attrs: { 'data-testid': testId }, style: { ...PLAIN_STYLE, boxShadow: true } },
        el('span', { text: 'Some words' }),
        el('img', { leaf: 'img', rect: [0, 0, 100, 60] }),
      );
    const nameOf = (...testIds: string[]) =>
      analyzeSnapshot(buildSnapshot(el('body', {}, ...testIds.map(tile)))).components.find(
        (c) => c.tag === 'div',
      );

    it('names by the value the instances share, strongly', () => {
      expect(nameOf('promo-tile', 'promo-tile', 'promo-tile')?.nameEvidence).toMatchObject({
        rule: 'test-id',
        strength: 'strong',
      });
      expect(nameOf('promo-tile', 'promo-tile', 'promo-tile')?.name).toBe('PromoTile');
    });

    it('names per-instance values by the words they share, never by one instance’s own word', () => {
      const named = nameOf('promo-tile-returns', 'promo-tile-delivery', 'promo-tile-sizes');
      expect(named?.name).toBe('PromoTile');
      expect(named?.nameEvidence).toMatchObject({ rule: 'test-id', strength: 'weak' });
    });

    it('says nothing when an instance has no test id or the values share no word', () => {
      expect(nameOf('promo-tile-returns', 'hero-card', 'promo-tile-sizes')?.nameEvidence.rule).not.toBe(
        'test-id',
      );
    });
  });
});
