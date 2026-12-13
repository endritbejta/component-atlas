import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { atomicKind } from './atomic';

/** The atomic kind of the first child of a body with `bodyProps`. */
const kindOf = (spec: ElementSpec, bodyProps: Omit<ElementSpec, 'tag' | 'children'> = {}) => {
  const logical = buildLogicalTree(buildSnapshotTree(buildNodes(el('body', bodyProps, spec))), 0);
  return atomicKind(logical, 1);
};

const icon = (props = {}) => el('i', { rect: [0, 0, 16, 16], ...props });
const sprite = el('div', { rect: [0, 0, 10, 10], style: { backgroundImage: 'url' } });

describe('atomicKind', () => {
  it('reads buttons and boxed links as controls, a plain link as nothing', () => {
    expect(kindOf(el('button', { role: 'button', text: 'Go' }))).toBe('control');
    expect(kindOf(el('a', { role: 'link', text: 'Buy', style: { backgroundColor: 'rgb(0, 0, 0)' } }))).toBe(
      'control',
    );
    expect(kindOf(el('a', { role: 'link', text: 'Read more', style: { display: 'block' } }))).toBeNull();
  });

  it('reads a link or button holding only an icon as an icon control: the vote arrow, a close ×', () => {
    expect(kindOf(el('a', { role: 'link', style: { display: 'block' } }, sprite))).toBe('icon-control');
    expect(kindOf(el('button', { role: 'button' }, el('span', {}, icon())))).toBe('icon-control');
  });

  it('does not read a link around a product photo as an icon control', () => {
    const photo = el('img', { role: 'img', rect: [0, 0, 200, 200] });
    expect(kindOf(el('a', { role: 'link', style: { display: 'block' } }, photo))).toBeNull();
  });

  it('reads a small painted rounded label as a badge, a large one as nothing', () => {
    const style = { backgroundColor: 'rgb(220, 50, 70)', borderRadius: 'pill' as const };
    expect(kindOf(el('span', { text: 'New', rect: [0, 0, 40, 20], style }))).toBe('badge');
    expect(kindOf(el('span', { text: 'New', rect: [0, 0, 40, 60], style }))).toBeNull();
    expect(
      kindOf(el('span', { text: 'New', rect: [0, 0, 40, 20], style: { borderRadius: 'pill' } })),
    ).toBeNull();
  });

  it('reads a row of three or more identical icons as a rating', () => {
    expect(kindOf(el('p', {}, icon(), icon(), icon(), icon(), icon()))).toBe('rating');
    expect(kindOf(el('p', {}, icon(), icon()))).toBeNull();
    expect(kindOf(el('p', {}, icon(), icon(), el('svg', { leaf: 'svg', rect: [0, 0, 16, 16] })))).toBeNull();
  });

  it('reads a row of three or more dots drawn in CSS as a dot indicator, not a rating', () => {
    const dot = (style = {}) =>
      el('div', {
        rect: [0, 0, 8, 8],
        style: { backgroundColor: 'rgb(87, 87, 87)', borderRadius: 'pill', ...style },
      });
    expect(kindOf(el('div', {}, dot(), dot(), dot()))).toBe('dot-indicator');
    // Square marks are drawn icons (a rating of CSS stars), and two dots are no run.
    expect(
      kindOf(
        el('div', {}, dot({ borderRadius: '0' }), dot({ borderRadius: '0' }), dot({ borderRadius: '0' })),
      ),
    ).toBe('rating');
    expect(kindOf(el('div', {}, dot(), dot()))).toBeNull();
  });

  it('reads a chip whose words sit in a plain label inside it as a badge', () => {
    const style = { backgroundColor: 'rgb(246, 254, 246)', borderRadius: 'pill' as const };
    const chip = (...children: ElementSpec[]) => el('div', { rect: [0, 0, 53, 20], style }, ...children);
    expect(kindOf(chip(el('span', { text: '+25%' })))).toBe('badge');
    expect(kindOf(chip(icon(), el('span', { text: 'Done' })))).toBe('badge');
    // A painted box inside, or a label too long for a status word, is something else.
    const painted = { backgroundColor: 'rgb(0, 0, 0)' };
    expect(kindOf(chip(el('span', { text: 'Done', style: painted })))).toBeNull();
    expect(kindOf(chip(el('span', { text: 'A whole sentence here' })))).toBeNull();
  });

  it('reads a boxed icon where the pointer starts as an icon control: a checkbox drawn as a span', () => {
    const checkbox = el(
      'span',
      {
        rect: [0, 0, 16, 16],
        style: { cursor: 'pointer', borderWidth: [1, 1, 1, 1], borderStyle: 'solid', borderRadius: '1-4' },
      },
      el('svg', { leaf: 'svg', rect: [0, 0, 16, 16] }),
    );
    expect(kindOf(checkbox)).toBe('icon-control');
    // Inherited from a clickable card, the pointer says nothing about the icon box.
    expect(kindOf(checkbox, { style: { cursor: 'pointer' } })).toBeNull();
  });

  it('reads an empty control drawn in CSS as an icon control, and a dot beside words as a badge', () => {
    const label = el('label', { rect: [0, 0, 29, 22], style: { padding: [0, 0, 0, 28], cursor: 'pointer' } });
    expect(kindOf(label)).toBe('icon-control');
    const dot = el('span', {
      rect: [0, 0, 8, 8],
      style: { backgroundColor: 'rgb(0, 128, 0)', borderRadius: 'pill' },
    });
    expect(kindOf(dot, { text: 'Active' })).toBe('badge');
    expect(kindOf(dot)).toBeNull();
  });

  it('reads what the author names a control or an indicator as one', () => {
    expect(kindOf(el('span', { text: 'World', classes: ['meta-data-tag'] }))).toBe('badge');
    expect(kindOf(el('div', { text: 'On', classes: ['toggle-switch'] }))).toBe('control');
    expect(kindOf(el('div', { classes: ['icheck-checkbox'] }, el('label', { rect: [0, 0, 20, 20] })))).toBe(
      'icon-control',
    );
    expect(kindOf(el('div', { text: 'Ok', classes: ['button-group'] }))).toBeNull();
  });
});
