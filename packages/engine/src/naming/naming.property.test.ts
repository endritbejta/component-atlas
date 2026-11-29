import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { PAGE, SETTINGS } from '../testing/arbitraries';
import { resolveNameCollisions, type NameClaim } from './collisions';
import { isPascalCase } from './identifier';

describe('naming and variant properties', () => {
  it('name every component and part with a PascalCase identifier', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        const { components } = analyzeSnapshot(snapshot, { settings });
        for (const component of components) {
          expect(isPascalCase(component.name), component.name).toBe(true);
          for (const part of component.parts) expect(isPascalCase(part.name), part.name).toBe(true);
        }
      }),
    );
  });

  it('never give two top-level components on a page the same name', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        const names = analyzeSnapshot(snapshot, { settings }).components.map((c) => c.name);
        expect(new Set(names).size).toBe(names.length);
      }),
    );
  });

  it('put every member atom of a component in exactly one of its variants', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        for (const component of analyzeSnapshot(snapshot, { settings }).components) {
          const inVariants = component.variants.flatMap((variant) => variant.atoms);
          expect([...inVariants].sort()).toEqual([...component.atoms].sort());
          const instances = component.variants.flatMap((variant) => variant.instances);
          expect(instances.sort((a, b) => a - b)).toEqual(component.instances);
        }
      }),
    );
  });

  it('resolve collisions the same way whatever order the claims come in', () => {
    const claim = fc.record({
      id: fc.integer({ min: 0, max: 0xffff }).map((n) => n.toString(16).padStart(4, '0')),
      instanceCount: fc.integer({ min: 1, max: 5 }),
      firstNode: fc.integer({ min: 0, max: 50 }),
      name: fc.constantFrom('Button', 'Card', 'Card2', 'FooterButton', 'NavItem'),
      context: fc.constantFrom(null, 'contentinfo', 'navigation'),
      classTokens: fc.constantFrom<readonly string[]>([], ['compact'], ['primary'], ['root']),
    });
    const claims = fc.uniqueArray(claim, { selector: (c) => c.id, maxLength: 8 });
    fc.assert(
      fc.property(claims, fc.nat(), (list: NameClaim[], seed) => {
        const shuffled = [...list].sort(
          (a, b) => ((a.firstNode * 31 + seed) % 7) - ((b.firstNode * 31 + seed) % 7),
        );
        const byId = (claimsIn: readonly NameClaim[]) => {
          const resolved = resolveNameCollisions(claimsIn);
          return new Map(claimsIn.map((c, i) => [c.id, resolved[i]?.name]));
        };
        const names = byId(list);
        expect(byId(shuffled)).toEqual(names);
        expect(new Set(names.values()).size).toBe(list.length);
        for (const name of names.values()) expect(isPascalCase(name ?? '')).toBe(true);
      }),
    );
  });
});
