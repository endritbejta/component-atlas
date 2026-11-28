// Entry point of the IIFE bundle injected into captured pages.
import { createPageHost, extractSnapshot, type ExtractOptions } from '@component-atlas/extractor';
import type { Snapshot } from '@component-atlas/schema';

export interface InjectedExtractor {
  extract(options: Pick<ExtractOptions, 'deep' | 'redactText'>): Promise<Snapshot>;
}

declare global {
  // A global the bundle defines and page.evaluate() reads; `var` is how a global is declared.
  var __componentAtlas: InjectedExtractor | undefined;
}

// Playwright sees open shadow roots only, which is what createPageHost resolves by default.
globalThis.__componentAtlas = {
  extract: (options) => extractSnapshot(document, createPageHost(), options),
};
