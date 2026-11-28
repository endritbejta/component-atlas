// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { pickAttributes } from './attrs';
import { resolveRole } from './roles';
import { isSkippedTag, opaqueLeafKind, overlayKind } from './skip-rules';

const element = (html: string): Element => {
  document.body.innerHTML = html;
  const first = document.body.firstElementChild;
  if (!first) throw new Error('no element in test markup');
  return first;
};

describe('skip rules', () => {
  it.each(['script', 'style', 'link', 'meta', 'noscript', 'template', 'head'])(
    'never records <%s>',
    (tag) => {
      expect(isSkippedTag(tag)).toBe(true);
    },
  );

  it.each(['div', 'svg', 'slot', 'dialog'])('records <%s>', (tag) => {
    expect(isSkippedTag(tag)).toBe(false);
  });

  it('records media, embeds and form controls as single leaves', () => {
    expect(
      ['img', 'svg', 'video', 'canvas', 'iframe', 'input', 'select', 'textarea'].map(opaqueLeafKind),
    ).toEqual(['img', 'svg', 'video', 'canvas', 'iframe', 'input', 'input', 'input']);
    expect(opaqueLeafKind('picture')).toBeUndefined();
  });
});

describe('overlayKind', () => {
  it('recognises dialogs by tag and by role', () => {
    expect(overlayKind(element('<dialog></dialog>'), 'dialog')).toBe('dialog');
    expect(overlayKind(element('<div role="alertdialog"></div>'), 'alertdialog')).toBe('dialog');
  });

  it('recognises menus by role and popovers by attribute', () => {
    expect(overlayKind(element('<ul role="menu"></ul>'), 'menu')).toBe('menu');
    expect(overlayKind(element('<div popover></div>'), null)).toBe('popover');
  });

  it('prefers the role over the popover attribute', () => {
    expect(overlayKind(element('<div popover role="menu"></div>'), 'menu')).toBe('menu');
  });

  it('treats anything else as not an overlay', () => {
    expect(overlayKind(element('<div class="modal"></div>'), null)).toBeNull();
  });
});

describe('resolveRole', () => {
  it('prefers the first token of an explicit role', () => {
    expect(resolveRole(element('<div role="Tab button"></div>'), false)).toBe('tab');
  });

  it('derives implicit roles from the tag and its attributes', () => {
    expect(resolveRole(element('<a href="/x"></a>'), false)).toBe('link');
    expect(resolveRole(element('<a name="anchor"></a>'), false)).toBeNull();
    expect(resolveRole(element('<input type="checkbox">'), false)).toBe('checkbox');
    expect(resolveRole(element('<input>'), false)).toBe('textbox');
    expect(resolveRole(element('<img alt="">'), false)).toBe('presentation');
    expect(resolveRole(element('<select multiple></select>'), false)).toBe('listbox');
    expect(resolveRole(element('<section aria-label="Deals"></section>'), false)).toBe('region');
    expect(resolveRole(element('<section></section>'), false)).toBeNull();
  });

  it('makes header and footer landmarks only outside sectioning content', () => {
    expect(resolveRole(element('<header></header>'), false)).toBe('banner');
    expect(resolveRole(element('<header></header>'), true)).toBeNull();
    expect(resolveRole(element('<footer></footer>'), false)).toBe('contentinfo');
  });
});

describe('pickAttributes', () => {
  it('keeps only type, href, aria-label, data-testid and name', () => {
    const link = element(
      '<a href="/p/1" aria-label="Shoe" data-testid="card" title="x" onclick="y" id="z"></a>',
    );
    expect(pickAttributes(link)).toEqual({ href: '/p/1', 'aria-label': 'Shoe', 'data-testid': 'card' });
  });

  it('keeps nothing but the type of a password field', () => {
    const password = element('<input type="password" name="pw" aria-label="Password" value="hunter2">');
    expect(pickAttributes(password)).toEqual({ type: 'password' });
  });

  it('caps long values such as data: URLs', () => {
    const link = element(`<a href="data:text/plain,${'x'.repeat(1000)}"></a>`);
    expect(pickAttributes(link).href).toHaveLength(256);
  });
});
