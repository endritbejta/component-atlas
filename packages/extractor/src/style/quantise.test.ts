import { describe, expect, it } from 'vitest';
import {
  aspectStep,
  backgroundImageKind,
  cursorKind,
  displayToken,
  firstFontFamily,
  fontWeightHundreds,
  hasBoxShadow,
  lineHeightRatio,
  radiusBucket,
  resolveRadius,
  roundOpacity,
  roundSpacing,
  widthRelation,
} from './quantise';

describe('style quantisation', () => {
  it('rounds spacing to 4 px', () => {
    expect([0, 1.9, 2, 5, 13.5, 15].map(roundSpacing)).toEqual([0, 0, 4, 4, 12, 16]);
  });

  it('buckets border radius as 0, 1-4, 5-12, 13+ or pill', () => {
    expect(radiusBucket(0, 100, 40)).toBe('0');
    expect(radiusBucket(4, 100, 40)).toBe('1-4');
    expect(radiusBucket(4.4, 100, 40)).toBe('5-12');
    expect(radiusBucket(12, 100, 40)).toBe('5-12');
    expect(radiusBucket(16, 300, 200)).toBe('13+');
  });

  it('calls a radius of half the shorter side or more a pill', () => {
    expect(radiusBucket(20, 100, 40)).toBe('pill');
    expect(radiusBucket(9999, 100, 40)).toBe('pill');
    expect(radiusBucket(6, 12, 12)).toBe('pill'); // a small circle, not 5-12
  });

  it('resolves percentage and elliptical radii against the box', () => {
    expect(resolveRadius('50%', 40, 40)).toBe(20);
    expect(resolveRadius('8px 4px', 100, 100)).toBe(8);
    expect(resolveRadius('0px', 100, 100)).toBe(0);
  });

  it('reduces box-shadow and background-image to their kind', () => {
    expect(hasBoxShadow('none')).toBe(false);
    expect(hasBoxShadow('rgba(0, 0, 0, 0.1) 0px 1px 2px 0px')).toBe(true);
    expect(backgroundImageKind('none')).toBe('none');
    expect(backgroundImageKind('url("https://cdn.example.com/a.png")')).toBe('url');
    expect(backgroundImageKind('linear-gradient(red, blue)')).toBe('gradient');
  });

  it('combines display with flex direction', () => {
    expect(displayToken('flex', 'column')).toBe('flex-col');
    expect(displayToken('inline-flex', 'row-reverse')).toBe('inline-flex-row-reverse');
    expect(displayToken('grid', 'column')).toBe('grid');
  });

  it('keeps font size in px and weight in hundreds', () => {
    expect(fontWeightHundreds('650')).toBe(700);
    expect(fontWeightHundreds('400')).toBe(400);
    expect(firstFontFamily('"Inter Variable", system-ui, sans-serif')).toBe('inter variable');
    expect(lineHeightRatio('24px', 16)).toBe(1.5);
    expect(lineHeightRatio('normal', 16)).toBeNull();
  });

  it('maps cursors onto pointer, text, not-allowed or default', () => {
    expect(['pointer', 'text', 'not-allowed', 'auto', 'grab'].map(cursorKind)).toEqual([
      'pointer',
      'text',
      'not-allowed',
      'default',
      'default',
    ]);
  });

  it('relates width to the parent as fill, a common fraction, or intrinsic', () => {
    expect(widthRelation(1000, 1000)).toBe('fill');
    expect(widthRelation(990, 1000)).toBe('fill');
    expect(widthRelation(316, 1000)).toBe('fraction'); // a third, minus gaps
    expect(widthRelation(500, 1000)).toBe('fraction');
    expect(widthRelation(120, 1000)).toBe('intrinsic');
    expect(widthRelation(120, 0)).toBe('intrinsic');
  });

  it('steps aspect ratio in whole log2 units', () => {
    expect(aspectStep(100, 100)).toBe(0);
    expect(aspectStep(160, 90)).toBe(1);
    expect(aspectStep(300, 100)).toBe(2);
    expect(aspectStep(90, 160)).toBe(-1);
    expect(aspectStep(100, 0)).toBeNull();
  });

  it('rounds opacity to two decimals', () => {
    expect(roundOpacity('0.333')).toBe(0.33);
    expect(roundOpacity('1')).toBe(1);
  });
});
