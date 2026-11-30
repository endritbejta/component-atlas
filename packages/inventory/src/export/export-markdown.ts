import {
  COMPONENT_CATEGORIES,
  type ComponentCategory,
  type ExportedComponent,
  type InventoryExport,
} from '@component-atlas/schema';

/**
 * A readable report of an export (plan §8.3): one table per category, then a
 * short section per component with its structure, style, variants and parts.
 * Rendered from the export itself, so the two never disagree, and as
 * deterministic: fixed locale, no clock. Thumbnails appear, inline as data
 * URIs, only when the export includes them.
 */
export function renderInventoryMarkdown(inventoryExport: InventoryExport): string {
  const { page, scan, overrides, components, hidden } = inventoryExport;
  const lines: string[] = [
    `# Component inventory: ${page.url}`,
    '',
    [
      `Scanned ${scan.scannedAt}`,
      `engine ${scan.engineVersion}`,
      plural(scan.elements, 'element'),
      plural(components.length, 'component'),
      `${plural(overrides.attached, 'override')} applied, ${count(overrides.unmatched)} unmatched`,
    ].join(' · '),
  ];
  if (scan.truncated)
    lines.push('', '> The scan stopped at the element cap: only the start of the page is covered.');

  for (const [category, members] of byCategory(components)) {
    lines.push('', `## ${title(category)}`, '', '| Component | Instances | Variants | Confidence |');
    lines.push('| --- | ---: | ---: | --- |');
    for (const component of members) {
      const edited = component.edits.length > 0 ? ' (edited)' : '';
      lines.push(
        `| ${cell(component.name)}${edited} | ${count(component.instanceCount)} | ${count(component.variants.length)} | ${confidence(component)} |`,
      );
    }
  }

  if (components.length > 0) lines.push('', '## Components');
  for (const component of components) lines.push('', ...section(component));

  if (hidden.length > 0) {
    lines.push('', '## Hidden', '', 'Marked "not a component":', '');
    for (const { name } of hidden) lines.push(`- ${name}`);
  }
  return `${lines.join('\n')}\n`;
}

function section(component: ExportedComponent): string[] {
  const lines = [
    `### ${component.name}`,
    '',
    `- ${component.category} · ${plural(component.instanceCount, 'instance')} · confidence ${confidence(component)}`,
    `- Name: ${nameLine(component)}`,
    `- Structure: ${code(component.structure)}`,
    `- Style: ${code(component.style)}`,
    `- Variants: ${component.variants.map((variant) => `${variant.label} (${count(variant.instanceCount)})`).join(', ')}`,
  ];
  if (component.parts.length > 0) {
    const parts = component.parts.map(
      (part) => `${part.name} (${part.category}, in ${Math.round(part.coverage * 100)}%)`,
    );
    lines.push(`- Parts: ${parts.join(', ')}`);
  }
  if (component.edits.length > 0) lines.push(`- Edited: ${component.edits.join(', ')}`);
  // `undefined`: the export leaves thumbnails out, so the report says nothing about them.
  if (component.thumbnail === null) lines.push('- Thumbnail: none captured');
  else if (component.thumbnail) lines.push('', `![${component.name}](${component.thumbnail.dataUri})`);
  return lines;
}

function nameLine({ nameSource, nameEvidence }: ExportedComponent): string {
  if (nameSource === 'user') return 'set by the user';
  if (nameSource === 'split' || nameEvidence === null) return 'given when the user split it off';
  return `${nameEvidence.signal} (${nameEvidence.strength} ${nameEvidence.rule} rule)`;
}

function byCategory(components: readonly ExportedComponent[]): [ComponentCategory, ExportedComponent[]][] {
  return COMPONENT_CATEGORIES.flatMap((category) => {
    const members = components.filter((component) => component.category === category);
    return members.length > 0 ? [[category, members] as [ComponentCategory, ExportedComponent[]]] : [];
  });
}

const integer = new Intl.NumberFormat('en-US');
const count = (value: number) => integer.format(value);
const plural = (value: number, noun: string) => `${count(value)} ${noun}${value === 1 ? '' : 's'}`;

const confidence = ({ confidence: { band, score } }: ExportedComponent) => `${band} (${score.toFixed(2)})`;

const title = (category: string) => category.charAt(0).toUpperCase() + category.slice(1);

/** A table cell: pipes would end it, and a newline the row. */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** An inline code span fenced by more backticks than the text holds in a row, so none ends it early. */
function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const padded = text.startsWith('`') || text.endsWith('`') ? ` ${text} ` : text;
  return `${fence}${padded}${fence}`;
}
