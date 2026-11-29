import { compareStrings, type ExactAtom } from '../atoms/exact-atoms';
import { VARIANT_MAX_DIFFERENCES } from '../config';
import { profileAtom, sharedValues, type AtomProfile } from '../similarity/atom-similarity';
import { colourName } from './colour-name';

/** A group of a component's member atoms that look the same, and what sets it apart. */
export interface DerivedVariant {
  /** `default` for the most common look, else the differences, joined: `danger`, `+ icon, red`. */
  readonly label: string;
  /** From the most common variant, most telling first: class modifiers, then structure, then style. */
  readonly differences: readonly string[];
  /** Member atoms, the most frequent first. */
  readonly atoms: readonly ExactAtom[];
  readonly instanceCount: number;
}

export const DEFAULT_VARIANT_LABEL = 'default';

/**
 * Variants of one component (plan §6.7). The atom with the most instances is
 * the base look; every other atom is described by how it differs from it:
 *
 * - class modifiers it adds (`btn--primary`, `is-active`, `badge-danger`);
 * - parts it has or lacks (`+ icon`, `no image`), from its path shingles;
 * - coarse style (`red`, `grey text`, `dimmed`, `bold`, `larger`).
 *
 * The first VARIANT_MAX_DIFFERENCES differences make the label; atoms with
 * the same label are one variant, and an atom with no difference the
 * signature can see joins the base. So every atom is in exactly one variant,
 * labels are short and come from the delta alone, and the same atoms always
 * give the same variants. Ordered: the base first, then by instance count,
 * then label.
 */
export function deriveVariants(
  atoms: readonly ExactAtom[],
  /** Clustering has profiled every atom already; tests pass none. */
  profileOf: (atom: ExactAtom) => AtomProfile = profileAtom,
): DerivedVariant[] {
  // Ties break by id, so the base look never depends on the order atoms arrive in.
  const ordered = [...atoms].sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id));
  const [base] = ordered;
  if (!base) return [];
  if (ordered.length === 1)
    return [
      { label: DEFAULT_VARIANT_LABEL, differences: [], atoms: ordered, instanceCount: base.instanceCount },
    ];
  const baseLook = lookOf(base, profileOf(base));

  const byLabel = new Map<string, { differences: string[]; atoms: ExactAtom[] }>();
  for (const atom of ordered) {
    const differences = atom === base ? [] : describeDelta(baseLook, lookOf(atom, profileOf(atom)));
    const shown = differences.slice(0, VARIANT_MAX_DIFFERENCES);
    const label = shown.length === 0 ? DEFAULT_VARIANT_LABEL : shown.join(', ');
    const group = byLabel.get(label) ?? { differences: shown, atoms: [] };
    group.atoms.push(atom);
    byLabel.set(label, group);
  }

  return [...byLabel]
    .map(([label, group]) => ({
      label,
      differences: group.differences,
      atoms: group.atoms,
      instanceCount: group.atoms.reduce((sum, atom) => sum + atom.instanceCount, 0),
    }))
    .sort(
      (a, b) =>
        Number(b.label === DEFAULT_VARIANT_LABEL) - Number(a.label === DEFAULT_VARIANT_LABEL) ||
        b.instanceCount - a.instanceCount ||
        compareStrings(a.label, b.label),
    );
}

/** What a variant label can be made of, for one atom. */
interface Look {
  readonly modifiers: ReadonlySet<string>;
  /** Readable names of the parts below the root: `icon`, `image`, `price`. */
  readonly parts: ReadonlySet<string>;
  /** Style-signature fields, or null for an unstyled atom. */
  readonly style: ReadonlyMap<string, string> | null;
}

function lookOf(atom: ExactAtom, profile: AtomProfile): Look {
  return {
    modifiers: new Set(sharedValues(atom.members.map((member) => member.classes.modifiers))),
    parts: new Set(profile.paths.map((path) => partName(path.slice(path.lastIndexOf('>') + 1)))),
    style:
      profile.style === null ? null : new Map([...profile.style].map(([key, field]) => [key, field.value])),
  };
}

function describeDelta(base: Look, other: Look): string[] {
  const differences: string[] = [];
  for (const modifier of [...other.modifiers].sort())
    if (!base.modifiers.has(modifier)) differences.push(modifier);
  for (const part of [...other.parts].sort()) if (!base.parts.has(part)) differences.push(`+ ${part}`);
  for (const part of [...base.parts].sort()) if (!other.parts.has(part)) differences.push(`no ${part}`);
  differences.push(...styleDelta(base.style, other.style));
  return differences;
}

function styleDelta(base: Look['style'], other: Look['style']): string[] {
  if (base === null || other === null) return base === other ? [] : [other === null ? 'unstyled' : 'styled'];
  const changed = (key: string) => base.get(key) !== other.get(key);
  const value = (key: string) => other.get(key) ?? '';
  const differences: string[] = [];
  const colour = (key: string, suffix: string) => {
    if (!changed(key)) return;
    const name = colourName(value(key));
    // Two shades with one name (a darker blue) are not worth a label word.
    if (name !== colourName(base.get(key) ?? '')) differences.push(`${name}${suffix}`);
  };
  colour('bg', '');
  if (!changed('bg')) colour('fg', ' text');
  if (changed('op')) differences.push(value('op') === 'dim' ? 'dimmed' : 'opaque');
  if (changed('fw')) differences.push(value('fw') === '7' ? 'bold' : 'regular');
  if (changed('fs')) differences.push(sizeWord(base.get('fs') ?? '', value('fs')));
  if (changed('bd')) differences.push(value('bd') === 'none' ? 'no border' : 'bordered');
  if (changed('r')) differences.push(value('r') === '0' ? 'square' : 'rounded');
  if (changed('sh')) differences.push(value('sh') === '1' ? 'shadow' : 'flat');
  return differences;
}

const SIZE_ORDER = ['xs', 's', 'm', 'l', 'xl', 'xxl'];

const sizeWord = (from: string, to: string): string =>
  SIZE_ORDER.indexOf(to) > SIZE_ORDER.indexOf(from) ? 'larger' : 'smaller';

/** `span[price]` → `price`, `svg` → `icon`: the words a person uses for a part. */
function partName(label: string): string {
  const kind = /\[(?:role=)?([a-z-]+)\]$/.exec(label)?.[1];
  if (kind && kind !== 'img') return kind;
  const tag = label.replace(/\[.*$/, '');
  return PART_WORDS[tag] ?? tag;
}

const PART_WORDS: Readonly<Record<string, string>> = {
  svg: 'icon',
  i: 'icon',
  img: 'image',
  picture: 'image',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  p: 'text',
  a: 'link',
  input: 'input',
  ul: 'list',
  ol: 'list',
};
