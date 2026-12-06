import path from 'node:path';
import { parseArgs } from 'node:util';
import { COMPONENT_CATEGORIES, type ComponentCategory } from '@component-atlas/schema';
import { AtlasError } from './errors';
import type { AdditionTarget } from './label-add';

/** Where the instances come from: a selector over the snapshot, or ids pinned by hand. */
export type NodeSource = { kind: 'selector'; selector: string } | { kind: 'nodes'; nodes: readonly number[] };

export interface AddComponentCommand {
  readonly kind: 'add-component';
  readonly dir: string;
  readonly source: NodeSource;
  readonly target: AdditionTarget;
  readonly notes: string | undefined;
  readonly unlabelledOnly: boolean;
}

/** `add-component <fixture-dir> (<selector> | --nodes …) (--id … --name … --category … | --extend …)`. */
export function parseAddComponent(argv: readonly string[], cwd: string): AddComponentCommand {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        nodes: { type: 'string' },
        id: { type: 'string' },
        name: { type: 'string' },
        category: { type: 'string' },
        synonym: { type: 'string', multiple: true },
        extend: { type: 'string' },
        notes: { type: 'string' },
        'unlabelled-only': { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    throw new AtlasError('bad_args', error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  const [dir, selector, ...extra] = positionals;
  if (dir === undefined || extra.length > 0)
    throw new AtlasError(
      'bad_args',
      'add-component takes a fixture directory and at most one quoted selector',
    );
  if ((selector === undefined) === (values.nodes === undefined))
    throw new AtlasError('bad_args', 'add-component takes either a selector or --nodes');
  return {
    kind: 'add-component',
    dir: path.resolve(cwd, dir),
    source:
      selector === undefined
        ? { kind: 'nodes', nodes: nodeList(values.nodes ?? '') }
        : { kind: 'selector', selector },
    target: additionTarget(values),
    notes: values.notes,
    unlabelledOnly: values['unlabelled-only'],
  };
}

interface TargetFlags {
  id?: string | undefined;
  name?: string | undefined;
  category?: string | undefined;
  synonym?: string[] | undefined;
  extend?: string | undefined;
}

function additionTarget({ id, name, category, synonym, extend }: TargetFlags): AdditionTarget {
  if (extend !== undefined) {
    // Extending keeps the component's identity: name, synonyms and category are not this command's to change.
    if ([id, name, category, synonym].some((value) => value !== undefined))
      throw new AtlasError('bad_args', '--extend takes no --id, --name, --category or --synonym');
    return { kind: 'extend', id: extend };
  }
  if (id === undefined || name === undefined || category === undefined)
    throw new AtlasError(
      'bad_args',
      'a new component needs --id, --name and --category (or use --extend <id>)',
    );
  return { kind: 'new', id, name, synonyms: synonym ?? [], category: componentCategory(category) };
}

const isCategory = (value: string): value is ComponentCategory =>
  (COMPONENT_CATEGORIES as readonly string[]).includes(value);

function componentCategory(value: string): ComponentCategory {
  if (!isCategory(value))
    throw new AtlasError('bad_args', `--category must be one of ${COMPONENT_CATEGORIES.join(', ')}`);
  return value;
}

function nodeList(raw: string): number[] {
  const parts = raw.split(',').map((part) => part.trim());
  // `Number('')` is 0, so an empty part would silently pin the root node.
  const ids = parts.map((part) => (part === '' ? Number.NaN : Number(part)));
  if (ids.some((id) => !Number.isInteger(id) || id < 0))
    throw new AtlasError('bad_args', `--nodes takes comma-separated node ids, got "${raw}"`);
  return ids;
}
