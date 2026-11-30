import type { Component, ComponentRef } from '@component-atlas/schema';
import { shapesOf, type AtomIndex } from './atom-index';

/** What an override keeps of the component it was made on, to find it again in later scans. */
export const componentRef = (component: Component, atoms: AtomIndex): ComponentRef => ({
  id: component.id,
  atoms: [...component.atoms].sort(),
  shapes: shapesOf(atoms, component.atoms),
  tag: component.tag,
  role: component.role,
  classTokens: [...component.classTokens],
  name: component.name,
});
