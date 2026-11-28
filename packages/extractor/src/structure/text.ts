import { TEXT_SAMPLE_MAX_LENGTH, type TextKind, type TextSummary } from '@component-atlas/schema';
import { SHORT_TEXT_MAX_LENGTH } from '../config';

const CURRENCY = String.raw`[$€£¥₹₩₽¢]|USD|EUR|GBP|CHF|JPY|kr|zł|R\$`;
const AMOUNT = String.raw`\d{1,3}(?:[.,\s ]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const PRICE = new RegExp(
  String.raw`^(?:(?:${CURRENCY})\s?[-–]?\s?(?:${AMOUNT})|(?:${AMOUNT})\s?(?:${CURRENCY}))$`,
  'i',
);
const NUMBER = /^[+\-−]?\d[\d.,\s ]*(?:%|[kmb])?$/i;

const MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?`;
const DATES = [
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/, // ISO 8601
  /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/, // 03/14/2025, 14.03.25
  new RegExp(String.raw`^${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}$`, 'i'), // March 14, 2025
  new RegExp(String.raw`^\d{1,2}(?:st|nd|rd|th)?\s+${MONTH},?\s+\d{4}$`, 'i'), // 14 March 2025
  new RegExp(String.raw`^${MONTH}\s+\d{4}$`, 'i'), // Mar 2025
];

/** Collapses runs of whitespace, as rendering does, and trims. */
export const normaliseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * The shape of a piece of text. Dynamic content differs in its words but not
 * in its kind, so "$12.99" and "€8,50" both read as `price`.
 */
export function classifyText(text: string): TextKind {
  if (text.length === 0) return 'none';
  if (PRICE.test(text)) return 'price';
  if (DATES.some((pattern) => pattern.test(text))) return 'date';
  if (NUMBER.test(text)) return 'number';
  return text.length <= SHORT_TEXT_MAX_LENGTH ? 'short' : 'long';
}

/** Summarises already-normalised text. With `redact`, the sample is left out. */
export function summariseText(text: string, redact: boolean): TextSummary {
  const kind = classifyText(text);
  if (kind === 'none') return { kind, len: 0 };
  const summary: TextSummary = { kind, len: text.length };
  if (!redact) summary.sample = text.slice(0, TEXT_SAMPLE_MAX_LENGTH);
  return summary;
}

/**
 * The element's own text: its direct text-node children, not its descendants'
 * (each descendant element carries its own). Cheaper than textContent, and it
 * keeps a card's title and price apart.
 */
export function ownText(element: Element): string {
  let text = '';
  for (let child = element.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue ?? '';
  }
  return normaliseWhitespace(text);
}
