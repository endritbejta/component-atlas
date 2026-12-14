import type { ComponentCategory, NameRule, NameStrength } from '@component-atlas/schema';
import { compareStrings } from '../atoms/exact-atoms';
import {
  CHIP_MAX_HEIGHT_PX,
  GEOMETRY_EDGE_PX,
  GEOMETRY_FULL_WIDTH_SHARE,
  GEOMETRY_SIDEBAR_MAX_WIDTH_SHARE,
  GEOMETRY_SIDEBAR_MIN_HEIGHT_SHARE,
  PRODUCT_CARD_MAX_PRICES,
  TEXT_NAME_MAX_WORDS,
} from '../config';
import { declaration } from '../fingerprint/declared-kind';
import { hasVisibleBox } from '../normalise/style-facts';
import { isPascalCase, splitWords, toPascalCase } from './identifier';
import type { NamingSubject } from './subject';
import { phraseWords } from './text-language';
import { meaningfulWords } from './words';
import {
  BLOCK_NOUN,
  CONTEXT_PREFIXES,
  DROPPED_NAME_WORDS,
  GENERIC_LANDMARK_WORDS,
  NAVIGATION_KINDS,
  ROLE_NOUNS,
  TAG_NOUNS,
  VOCABULARY,
  type Noun,
} from './vocabulary';

/** A rule's answer: a base name (before collisions are resolved), its category and why. */
export interface NameCandidate {
  readonly name: string;
  readonly category: ComponentCategory;
  readonly rule: NameRule;
  readonly strength: NameStrength;
  /** The evidence in a few words, for the panel's "why this name": `class "nav-item"`. */
  readonly signal: string;
  /**
   * Position of the answering rule in the list: lower is more trusted, and
   * wins a collision (`collisions.ts`). Rule ids are not unique positions
   * (two rules read content), so the position is carried, not looked up.
   */
  readonly order: number;
}

/**
 * One naming rule (plan §6.9): reads a subject, returns a name or null.
 *
 * This list is the extension point for source evidence. Phase 3's framework
 * names (React `displayName`, Vue, Angular and Svelte component identities,
 * source maps) arrive as a rule placed first, reading evidence the subject
 * will carry; LLM naming (Phase 4) only renames components whose rule here is
 * weak. Neither needs the rules below to change.
 */
export interface NamingRule {
  readonly id: NameRule;
  readonly strength: NameStrength;
  readonly apply: (subject: NamingSubject) => Omit<NameCandidate, 'rule' | 'strength' | 'order'> | null;
}

const fromNoun = (noun: Noun, signal: string) => ({ name: noun.name, category: noun.category, signal });

/** Plan rule 2: a custom element's tag is the component's own name. `<product-card>` → ProductCard. */
const customElement: NamingRule = {
  id: 'custom-element',
  strength: 'strong',
  apply: ({ root }) => {
    if (!root.tag.includes('-')) return null;
    const words = meaningfulWords(root.tag);
    return { name: toPascalCase(words), category: categoryOf(words), signal: `custom element <${root.tag}>` };
  },
};

/** A test id the instances share names the component for the team's own tests: `data-testid="product-card"`. */
const testId: NamingRule = {
  id: 'test-id',
  strength: 'strong',
  apply: ({ testIds }) => {
    for (const value of testIds.shared) {
      const words = meaningfulWords(value);
      if (words.length > 0)
        return { name: toPascalCase(words), category: categoryOf(words), signal: `data-testid "${value}"` };
    }
    return null;
  },
};

/**
 * Test ids that differ per instance (`footer-link-returns`) name each
 * instance; the words they all share (`footer link`) are the component's
 * name, as far as the ids say. A guess: what was left out was a per-instance
 * word, but the words left are the test's structure (`filters-panel`), not
 * always the design system's name.
 */
const testIdWords: NamingRule = {
  id: 'test-id',
  strength: 'weak',
  apply: ({ testIds }) => {
    const words = testIds.commonWords;
    if (words.length === 0) return null;
    return {
      name: toPascalCase(words),
      category: categoryOf(words),
      signal: `words of every data-testid "${words.join(' ')}"`,
    };
  },
};

/**
 * Plan rule 4's content signature, ahead of the roles: a list item or link
 * showing a single wide graphic and no text is a wordmark, a logo (a
 * customer logo wall, a sponsor strip). Icons are square; a logo is the
 * brand's name drawn, so it is wide. A wide graphic in a plain box is more
 * often a chart.
 */
const logo: NamingRule = {
  id: 'content',
  strength: 'strong',
  apply: ({ root, content: c }) =>
    (root.role === 'listitem' || root.role === 'link') &&
    c.images + c.icons === 1 &&
    c.wideGraphics === 1 &&
    c.texts === 0
      ? { name: 'Logo', category: 'media', signal: 'one wide graphic, no text' }
      : null,
};

/**
 * The words the instances agree on (`text-evidence.ts`), ahead of the role
 * nouns: every control is a `button` to ARIA, but the people using the page
 * read "Add to cart". A control's label becomes a verb or object phrase
 * plus its head noun (`AddToCartButton`, `LearnMoreLink`), a landmark's a
 * qualified landmark (`RelatedNav`, `TableOfContents`). A block's
 * `aria-label` names it only when it is a qualified name already
 * ("shopping tile"): the block has no head noun of its own to add.
 * Breadcrumb and pagination navs keep their ARIA names, which say more than
 * their labels.
 */
const text: NamingRule = {
  id: 'text',
  strength: 'strong',
  apply: ({ root, atomic, text: agreed, classTokens }) => {
    if (!agreed) return null;
    if (root.role === 'navigation') {
      const hints = [agreed.phrase, root.attrs['aria-label'] ?? '', ...classTokens].join(' ');
      if (NAVIGATION_KINDS.some(([pattern]) => pattern.test(hints))) return null;
    }
    const phrase = phraseWords(agreed.phrase, TEXT_NAME_MAX_WORDS);
    if (!phrase) return null;
    const head = agreed.kind === 'control' ? controlHead(root.role, atomic) : landmarkHead(root.role);
    const words = toPascalCase(phrase.words);
    // A label ending in a component noun is already a name: "cookie banner", "shopping tile".
    const last = VOCABULARY.get(phrase.words.at(-1) ?? '');
    const named = agreed.kind !== 'control' && last !== undefined && last.generic !== true;
    // A one-word block label is the bare noun ("product"), which the content and class rules find
    // with more evidence; it names the block only when it qualifies the noun.
    if (agreed.kind === 'block' && !(named && phrase.words.length > 1) && !phrase.whole) return null;
    const name = phrase.whole || named || words.endsWith(head.name) ? words : `${words}${head.name}`;
    const seen = agreed.instances > 1 ? ` on ${agreed.agreeing} of ${agreed.instances}` : '';
    return {
      name,
      category: phrase.category ?? (named ? categoryOf(phrase.words) : head.category),
      signal: `${agreed.source} "${agreed.phrase}"${seen}`,
    };
  },
};

/** What a labelled control is: a tab, a menu item, a link, or (drawn as one or not) a button. */
function controlHead(role: string | null, atomic: NamingSubject['atomic']): Noun {
  if (role === 'tab' || role === 'menuitem') return ROLE_NOUNS[role] ?? BLOCK_NOUN;
  if (role === 'link' && atomic !== 'control' && atomic !== 'icon-control')
    return { name: 'Link', category: 'navigation' };
  return { name: 'Button', category: 'control' };
}

/** What a labelled landmark is: a nav, a sidebar, a section. */
function landmarkHead(role: string | null): Noun {
  if (role === 'navigation') return { name: 'Nav', category: 'navigation' };
  if (role === 'complementary') return { name: 'Sidebar', category: 'layout' };
  return { name: 'Section', category: 'layout' };
}

/** Plan rule 3: landmarks and widget roles that say what they are. */
const aria: NamingRule = {
  id: 'aria',
  strength: 'strong',
  apply: (subject) => {
    const { root, atomic, landmark, classTokens } = subject;
    const role = root.role;
    if (role === null) return null;
    if (role === 'navigation') {
      const hints = [root.attrs['aria-label'] ?? '', ...classTokens].join(' ');
      const kind = NAVIGATION_KINDS.find(([pattern]) => pattern.test(hints));
      if (kind) return fromNoun(kind[1], `navigation marked "${hints.match(kind[0])?.[0] ?? ''}"`);
    }
    if ((role === 'form' || role === 'region') && !landmark) return null;
    if (authorNamesOtherKind(subject)) return null;
    if (role === 'button' || role === 'link') {
      if (atomic === 'icon-control')
        return { name: 'IconButton', category: 'control', signal: `${role} with only an icon` };
      // A boxed link around a heading is a card the whole of which is clickable: the content rule names it.
      if (role === 'link')
        return atomic === 'control' && subject.content.headings === 0
          ? { name: 'Button', category: 'control', signal: 'link drawn as a button' }
          : null;
    }
    if (role === 'navigation') {
      const where = placement(subject);
      if (where === 'side')
        return { name: 'Sidebar', category: 'navigation', signal: 'navigation at a side' };
      if (where === 'top')
        return { name: 'Navbar', category: 'navigation', signal: 'navigation across the top' };
    }
    // `landmarkClass` names it in the author's words, which say more than "a navigation".
    if (landmark && landmarkKindToken(role, classTokens) !== undefined) return null;
    const noun = ROLE_NOUNS[role];
    return noun ? fromNoun(noun, `role ${role}`) : null;
  },
};

/** Layout and navigation words: what kind of page part a landmark is. */
const LANDMARK_KIND_CATEGORIES: ReadonlySet<ComponentCategory> = new Set(['layout', 'navigation']);

/**
 * The class token that says which part of the page a landmark with a
 * generic role is (`GENERIC_LANDMARK_WORDS`), if one does: `nav.navbar` is a
 * Navbar and `section.promo-banner` a PromoBanner, while `nav.main-nav` says
 * no more than its role.
 */
function landmarkKindToken(role: string | null, classTokens: readonly string[]): string | undefined {
  const roleWords = role === null ? undefined : GENERIC_LANDMARK_WORDS[role];
  if (!roleWords) return undefined;
  const namesKind = (word: string): boolean => {
    const entry = VOCABULARY.get(word);
    return (
      entry !== undefined &&
      entry.generic !== true &&
      LANDMARK_KIND_CATEGORIES.has(entry.category) &&
      !roleWords.has(word)
    );
  };
  return bestToken(classTokens, (words) => words.some(namesKind));
}

/** A generic landmark named by the class that says which part of the page it is (`landmarkKindToken`). */
const landmarkClass: NamingRule = {
  id: 'class',
  strength: 'strong',
  apply: ({ root, landmark, classTokens }) => {
    const token = landmark ? landmarkKindToken(root.role, classTokens) : undefined;
    if (token === undefined) return null;
    const words = meaningfulWords(token);
    return {
      name: toPascalCase(words),
      category: categoryOf(words),
      signal: `class "${token}" on a landmark`,
    };
  },
};

/**
 * A small unit its author declares (`declared-kind.ts`) is called what the
 * author calls it: `MuiCheckbox-root` is a Checkbox, `MetaDataTagStyled` a
 * Tag, `chip` a Chip. Ahead of the content rule, which reads only the box
 * and would call all three a Badge or nothing; after the roles, which
 * already say what a `button` is.
 */
const declared: NamingRule = {
  id: 'class',
  strength: 'strong',
  apply: ({ root }) => {
    const unit = declaration(root);
    return unit
      ? { name: unit.noun, category: unit.category, signal: `declared ${unit.noun.toLowerCase()}` }
      : null;
  },
};

/** Plan rule 4: content signatures and atomic kinds. Image + heading + price is a product card. */
const content: NamingRule = {
  id: 'content',
  strength: 'strong',
  apply: ({ root, atomic, content: c, childCount }) => {
    const boxed = hasVisibleBox(root.style);
    if (atomic === 'rating')
      return { name: 'Rating', category: 'indicator', signal: 'a row of identical icons' };
    if (atomic === 'dot-indicator')
      return { name: 'DotIndicator', category: 'indicator', signal: 'a row of identical dots' };
    if (atomic === 'badge') return { name: 'Badge', category: 'indicator', signal: 'a small rounded label' };
    if (c.inputs > 0 && (root.tag === 'form' || c.controls > 0)) {
      if (c.searchInputs > 0) return { name: 'SearchForm', category: 'form', signal: 'a search input' };
      if (root.tag === 'form') return { name: 'Form', category: 'form', signal: 'a form with inputs' };
      if (c.inputs === 1) return { name: 'InputGroup', category: 'form', signal: 'an input with a button' };
    }
    // More prices than one card shows (a price list, a comparison table) is not one product.
    const pricedProduct = c.prices > 0 && c.prices <= PRODUCT_CARD_MAX_PRICES;
    if (pricedProduct && (c.images > 0 || c.headings > 0 || c.productCtas > 0)) {
      const parts = [
        'price',
        c.images > 0 ? 'image' : '',
        c.headings > 0 ? 'heading' : '',
        c.productCtas > 0 ? 'call to action' : '',
      ];
      return { name: 'ProductCard', category: 'card', signal: parts.filter(Boolean).join(' + ') };
    }
    if (c.roundImages > 0 && c.headings + c.links > 0 && c.images === c.roundImages)
      return { name: 'UserCard', category: 'card', signal: 'round image + name' };
    if (c.images > 0 && c.headings > 0 && c.paragraphs + c.links > 0)
      return { name: 'ArticleCard', category: 'card', signal: 'image + heading + text' };
    // One figure in display type with words beside it, and no picture to show: a KPI tile.
    if (boxed && c.figures === 1 && c.images === 0 && c.prices === 0 && c.texts >= 2)
      return { name: 'StatCard', category: 'card', signal: 'a box showing one figure and its label' };
    if (c.headings > 0 && boxed && childCount >= 2)
      return { name: 'Card', category: 'card', signal: 'a painted box with a heading' };
    if (c.prices === 1 && root.text.kind === 'price')
      return { name: 'Price', category: 'indicator', signal: 'a price' };
    return null;
  },
};

/**
 * Plan rule 5: the class vocabulary. A token holding a component word names
 * it, in the author's words. A token that is only a generic head (`item`,
 * `link`) is qualified by the landmark around it, as the context rule would:
 * an `item` in a nav is a NavItem.
 */
const classVocabulary: NamingRule = {
  id: 'class',
  strength: 'strong',
  apply: ({ classTokens, context: around }) => {
    const token = bestToken(classTokens, (words) => words.some((word) => VOCABULARY.has(word)));
    if (!token) return null;
    const words = meaningfulWords(token);
    const prefix = around === null ? undefined : CONTEXT_PREFIXES[around];
    const bare = words.every((word) => VOCABULARY.get(word)?.generic === true);
    const name = toPascalCase(words);
    return {
      name: bare && prefix ? `${prefix}${name}` : name,
      category: categoryOf(words),
      signal: bare && prefix ? `class "${token}" inside ${around ?? ''}` : `class "${token}"`,
    };
  },
};

/**
 * A button, or a link drawn as one, whose author names it as another kind
 * of component (`navitem`, `pill`, `customer-card`): its role says only
 * that it is clicked, which is true of a sidebar item and a card alike, so
 * the aria rule leaves it to the class rules. A class naming a control
 * (`btn`, `icon-button`), or naming nothing the vocabulary knows, leaves
 * the role to name it. The class rules then answer in their own place, so
 * the name ranks in a collision as any class name does. On the tuning pages
 * (engine 0.12.0), the label's name was the class's for 4 of the
 * components this reaches and the role's for 1.
 */
function authorNamesOtherKind(subject: NamingSubject): boolean {
  const { root, atomic } = subject;
  const drawnControl =
    root.role === 'button' || (root.role === 'link' && (atomic === 'control' || atomic === 'icon-control'));
  if (!drawnControl) return false;
  const answer = declared.apply(subject) ?? classVocabulary.apply(subject);
  // `nameSubject` would skip an answer that is no identifier, and the role must then still name it.
  return answer !== null && answer.category !== 'control' && isPascalCase(answer.name);
}

/** A link or list item inside a landmark: `FooterLink`, `NavItem` ("a list of links inside nav"). */
const context: NamingRule = {
  id: 'context',
  strength: 'weak',
  apply: ({ root, context: around, content: c }) => {
    if (around === null) return null;
    const prefix = CONTEXT_PREFIXES[around];
    // A list item holding one link is that link: `FooterLink`; one holding more is an item.
    const head =
      root.role === 'link' ? 'Link' : root.role === 'listitem' ? (c.links === 1 ? 'Link' : 'Item') : null;
    if (!prefix || !head) return null;
    return { name: `${prefix}${head}`, category: 'navigation', signal: `${root.tag} inside ${around}` };
  },
};

/**
 * A link, or a list item holding one link, in the page footer: footer link
 * lists are the most uniform pattern on the web, and the footer says what
 * they are better than the site's class or test id for them
 * (`section-item`, `footer-navigation-panel-link-returns`). Ahead of the
 * class and test-id rules; other landmarks keep the order, since a nav's
 * items are named in more ways (tabs, rail items, menu items).
 */
const footerLink: NamingRule = {
  id: 'context',
  strength: 'weak',
  apply: (subject) => (subject.context === 'contentinfo' ? context.apply(subject) : null),
};

/** Any other author-written class token, as a weak name: `story-row` → StoryRow. */
const className: NamingRule = {
  id: 'class-name',
  strength: 'weak',
  apply: ({ classTokens }) => {
    const token = bestToken(classTokens, () => true);
    if (!token) return null;
    const words = meaningfulWords(token);
    return { name: toPascalCase(words), category: categoryOf(words), signal: `class "${token}"` };
  },
};

/** Where a one-off region sits on the page: the layout slots a header, footer or sidebar fill. */
type Placement = 'top' | 'bottom' | 'side';

function placement({ root, page, instanceCount }: NamingSubject): Placement | null {
  if (instanceCount !== 1 || page.width === 0) return null;
  const [x, y, width, height] = root.rect;
  if (width >= GEOMETRY_FULL_WIDTH_SHARE * page.width) {
    if (y <= GEOMETRY_EDGE_PX && height < page.viewportHeight) return 'top';
    if (y + height >= page.height - GEOMETRY_EDGE_PX) return 'bottom';
  }
  const atSide = x <= GEOMETRY_EDGE_PX || x + width >= page.width - GEOMETRY_EDGE_PX;
  const tallAndNarrow =
    width <= GEOMETRY_SIDEBAR_MAX_WIDTH_SHARE * page.width &&
    height >= GEOMETRY_SIDEBAR_MIN_HEIGHT_SHARE * page.viewportHeight;
  return atSide && tallAndNarrow ? 'side' : null;
}

const PLACED_NOUNS: Readonly<Record<Placement, Noun & { readonly signal: string }>> = {
  top: { name: 'Header', category: 'layout', signal: 'full width at the top' },
  bottom: { name: 'Footer', category: 'layout', signal: 'full width at the bottom' },
  side: { name: 'Sidebar', category: 'layout', signal: 'tall and narrow at a side' },
};

/** Plan rule 6: where and how big. Full width at the top is a header; small and pill-round, a chip. */
const geometry: NamingRule = {
  id: 'geometry',
  strength: 'weak',
  apply: (subject) => {
    const { root } = subject;
    if (
      root.style?.borderRadius === 'pill' &&
      root.rect[3] <= CHIP_MAX_HEIGHT_PX &&
      root.text.kind !== 'none'
    )
      return { name: 'Chip', category: 'control', signal: 'small and pill-shaped' };
    const where = placement(subject);
    return where === null ? null : PLACED_NOUNS[where];
  },
};

/** Plan rule 7, the fallback: what the root tag is. Always answers. */
const structure: NamingRule = {
  id: 'structure',
  strength: 'fallback',
  apply: ({ root }) => fromNoun(TAG_NOUNS[root.tag] ?? BLOCK_NOUN, `<${root.tag}>`),
};

/** In order; the first rule that answers names the component. The last always answers. */
export const NAMING_RULES: readonly NamingRule[] = [
  customElement,
  logo,
  text,
  aria,
  landmarkClass,
  declared,
  content,
  footerLink,
  testId,
  classVocabulary,
  context,
  testIdWords,
  className,
  geometry,
  structure,
];

export function nameSubject(
  subject: NamingSubject,
  rules: readonly NamingRule[] = NAMING_RULES,
): NameCandidate {
  for (const [order, rule] of rules.entries()) {
    const answer = rule.apply(subject);
    if (answer && isPascalCase(answer.name))
      return { ...answer, rule: rule.id, strength: rule.strength, order };
  }
  // Unreachable with NAMING_RULES, whose last rule always answers; a custom list may not.
  return {
    ...fromNoun(BLOCK_NOUN, 'no rule answered'),
    rule: structure.id,
    strength: structure.strength,
    order: rules.length,
  };
}

/**
 * The token that best names the component among those `accepts` keeps:
 * fewest words first (the BEM block over its elements, `badge` over
 * `navbar-badge`), then the one with less scaffolding (`sidebar-item` over
 * `collapse__header-wrapper`: a token that says `wrapper` names the box
 * around the component), then alphabetical, so the choice is deterministic.
 */
function bestToken(
  tokens: readonly string[],
  accepts: (words: readonly string[]) => boolean,
): string | undefined {
  return tokens
    .map((token) => ({ token, words: meaningfulWords(token), scaffolding: scaffoldingWords(token) }))
    .filter(({ words }) => words.length > 0 && accepts(words))
    .sort(
      (a, b) =>
        a.words.length - b.words.length || a.scaffolding - b.scaffolding || compareStrings(a.token, b.token),
    )[0]?.token;
}

/** Styling and markup words in a token, which a name built from it drops (`DROPPED_NAME_WORDS`). */
const scaffoldingWords = (token: string): number =>
  splitWords(token).filter((word) => DROPPED_NAME_WORDS.has(word)).length;

/**
 * The category of a run of words: the last vocabulary word decides, unless it
 * is generic (`item`, `link`), when an earlier specific word decides instead.
 */
export function categoryOf(words: readonly string[]): ComponentCategory {
  let generic: ComponentCategory | undefined;
  for (let i = words.length - 1; i >= 0; i--) {
    const entry = VOCABULARY.get(words[i] ?? '');
    if (!entry) continue;
    if (!entry.generic) return entry.category;
    generic ??= entry.category;
  }
  return generic ?? 'other';
}
