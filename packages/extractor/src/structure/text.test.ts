// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { classifyText, ownText, summariseText } from './text';

describe('classifyText', () => {
  it.each(['$12.99', '€8,50', '12,99 €', '£1,299.00', 'USD 40', '1.299 kr', '$ 5'])(
    'reads %s as a price',
    (text) => {
      expect(classifyText(text)).toBe('price');
    },
  );

  it.each(['42', '1,204', '-3.5', '87%', '12k', '1 024'])('reads %s as a number', (text) => {
    expect(classifyText(text)).toBe('number');
  });

  it.each([
    '2025-03-14',
    '2025-03-14T09:30',
    '03/14/2025',
    '14.03.25',
    'March 14, 2025',
    '14 Mar 2025',
    'Sep 2024',
  ])('reads %s as a date', (text) => {
    expect(classifyText(text)).toBe('date');
  });

  it('reads up to 60 characters of prose as short and more as long', () => {
    expect(classifyText('Add to cart')).toBe('short');
    expect(classifyText('x'.repeat(60))).toBe('short');
    expect(classifyText('x'.repeat(61))).toBe('long');
  });

  it('reads empty text as none', () => {
    expect(classifyText('')).toBe('none');
  });

  it('does not mistake prose that merely contains numbers for a number or price', () => {
    expect(classifyText('3 items in your cart')).toBe('short');
    expect(classifyText('Save $5 today')).toBe('short');
  });
});

describe('summariseText', () => {
  it('keeps a sample of at most 40 characters and the full length', () => {
    const text = 'A'.repeat(100);
    expect(summariseText(text, false)).toEqual({ kind: 'long', len: 100, sample: 'A'.repeat(40) });
  });

  it('leaves the sample out when redacting, but keeps kind and length', () => {
    expect(summariseText('$12.99', true)).toEqual({ kind: 'price', len: 6 });
  });

  it('has no sample when there is no text', () => {
    expect(summariseText('', false)).toEqual({ kind: 'none', len: 0 });
  });
});

describe('ownText', () => {
  it("reads only the element's own text nodes, with whitespace collapsed", () => {
    document.body.innerHTML = '<p id="p">  Total:\n  <b>$12</b>  incl. tax  </p>';
    expect(ownText(document.getElementById('p') as Element)).toBe('Total: incl. tax');
  });
});
