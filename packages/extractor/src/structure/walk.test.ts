// @vitest-environment happy-dom
import type { NodeRecord } from '@component-atlas/schema';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_RUN_LENGTH } from '../config';
import { openShadowRootsOnly } from '../host';
import { extractStructure, type Structure, type StructureOptions } from './walk';

const defaults: StructureOptions = {
  redactText: false,
  maxElements: 60_000,
  resolveShadowRoot: openShadowRootsOnly,
};

function walk(options: Partial<StructureOptions> = {}): Structure {
  const work = extractStructure(document, { ...defaults, ...options });
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** One line per node, indented by depth: `tag.leaf[flags]`. Reads like the DOM it came from. */
const outline = (nodes: NodeRecord[]) =>
  nodes.map((node) => {
    const flags = [
      node.hidden && `hidden=${node.hidden}`,
      node.shadowHost !== undefined && `host=${node.shadowHost}`,
      node.repeatsOmitted && `+${node.repeatsOmitted}`,
    ].filter(Boolean);
    return `${'  '.repeat(node.depth)}${node.tag}${node.leaf ? `.${node.leaf}` : ''}${flags.length ? ` [${flags.join(' ')}]` : ''}`;
  });

beforeEach(() => {
  document.head.innerHTML = '<title>t</title><style>.x{}</style>';
  document.body.innerHTML = '';
});

describe('extractStructure', () => {
  it('records the document in pre-order with parents before children', () => {
    document.body.innerHTML = '<main><h1>Title</h1><p>Body <b>bold</b></p></main>';

    const { nodes } = walk();

    expect(outline(nodes)).toEqual([
      'html',
      '  body',
      '    main',
      '      h1.text',
      '      p',
      '        b.text',
    ]);
    for (const node of nodes) {
      expect(node.id).toBe(nodes.indexOf(node));
      expect(node.parent).toBeLessThan(node.id);
    }
    expect(nodes[3]).toMatchObject({ role: 'heading', text: { kind: 'short', len: 5, sample: 'Title' } });
  });

  it('skips head, scripts, styles and templates with everything inside them', () => {
    document.body.innerHTML =
      '<script>1</script><noscript><p>no</p></noscript><template><p>t</p></template><div></div>';
    expect(outline(walk().nodes)).toEqual(['html', '  body', '    div']);
  });

  it('records an <svg> as one leaf, without its paths', () => {
    document.body.innerHTML = '<button><svg><g><path d="M0 0"/></g></svg>Buy</button>';
    expect(outline(walk().nodes)).toEqual(['html', '  body', '    button', '      svg.svg']);
  });

  it('drops hidden elements but keeps hidden dialogs, menus and popovers, flagged with their content', () => {
    document.body.innerHTML = `
      <div style="display:none"><p>gone</p></div>
      <div style="visibility:hidden">gone too</div>
      <dialog><form><button>Close</button></form></dialog>
      <ul role="menu" style="display:none"><li>Item</li></ul>
      <div popover style="display:none">Tip</div>`; // browsers hide [popover] by default; happy-dom does not

    expect(outline(walk().nodes)).toEqual([
      'html',
      '  body',
      '    dialog [hidden=dialog]',
      '      form [hidden=dialog]',
      '        button.text [hidden=dialog]',
      '    ul [hidden=menu]',
      '      li.text [hidden=menu]',
      '    div.text [hidden=popover]',
    ]);
  });

  it('walks open shadow trees right after their host, before the light-DOM children', () => {
    document.body.innerHTML = '<x-card><span slot="title">Light</span></x-card><div id="closed"></div>';
    const card = document.querySelector('x-card');
    card
      ?.attachShadow({ mode: 'open' })
      .append(document.createElement('header'), document.createElement('slot'));
    document.getElementById('closed')?.attachShadow({ mode: 'closed' }).append(document.createElement('p'));

    const { nodes, shadowRoots } = walk();

    expect(outline(nodes)).toEqual([
      'html',
      '  body',
      '    x-card',
      '      header [host=2]',
      '      slot [host=2]',
      '      span.text',
      '    div',
    ]);
    expect(shadowRoots).toBe(1);
  });

  it('descends into closed shadow roots when the host can resolve them', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const closed = host.attachShadow({ mode: 'closed' });
    closed.append(document.createElement('p'));

    const { nodes } = walk({ resolveShadowRoot: (element) => (element === host ? closed : null) });

    expect(outline(nodes)).toEqual(['html', '  body', '    div', '      p [host=2]']);
  });

  it(`keeps the first ${MAX_RUN_LENGTH} of a long run of identical siblings and counts the rest`, () => {
    document.body.innerHTML = `<ul>${'<li><a href="#">x</a></li>'.repeat(MAX_RUN_LENGTH + 50)}<li>different</li></ul>`;

    const { nodes, omitted } = walk();

    const items = nodes.filter((node) => node.tag === 'li');
    expect(items).toHaveLength(MAX_RUN_LENGTH + 1);
    expect(items[MAX_RUN_LENGTH - 1]?.repeatsOmitted).toBe(50);
    expect(items.at(-1)?.text.sample).toBe('different');
    expect(omitted).toBe(50);
    // Dropping the tail leaves the array dense and pre-ordered.
    nodes.forEach((node, index) => {
      expect(node.id).toBe(index);
    });
  });

  it('never reads what was typed into form controls', () => {
    document.body.innerHTML = '<textarea>draft</textarea><input type="password" name="pw" value="hunter2">';
    const textarea = document.querySelector('textarea');
    if (textarea) textarea.value = 'secret';

    const [, , area, password] = walk().nodes;

    expect(area).toMatchObject({ tag: 'textarea', leaf: 'input', text: { kind: 'none', len: 0 } });
    expect(password).toMatchObject({ tag: 'input', leaf: 'input', attrs: { type: 'password' } });
    expect(JSON.stringify(walk().nodes)).not.toMatch(/secret|hunter2|draft|pw/);
  });

  it('stops at maxElements and reports truncation', () => {
    document.body.innerHTML = '<p>a</p>'.repeat(10);
    const result = walk({ maxElements: 5 });
    expect(result.nodes).toHaveLength(5);
    expect(result.truncated).toBe(true);
  });

  it('leaves out text samples when redacting', () => {
    document.body.innerHTML = '<p>Jane Doe</p>';
    expect(walk({ redactText: true }).nodes[2]?.text).toEqual({ kind: 'short', len: 8 });
  });

  it('gives structurally identical subtrees the same hash, whatever their text', () => {
    document.body.innerHTML =
      '<article><h3>Red dress</h3><span>$40</span></article><article><h3>Blue tee</h3><span>€12</span></article>';
    const { nodes, hashes } = walk();
    const [first, second] = nodes.filter((node) => node.tag === 'article').map((node) => hashes[node.id]);
    expect(first).toBe(second);
  });
});
