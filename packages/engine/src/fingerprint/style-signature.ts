import type { StyleVector } from '@component-atlas/schema';
import { BOLD_WEIGHT, FONT_SIZE_BUCKETS } from '../config';
import { coarseColour, hasBorder } from '../normalise/style-facts';

/** Signature of a node pass 2 did not style. */
export const UNSTYLED_SIGNATURE = 'unstyled';

/**
 * Coarse style signature of a candidate's root (plan §6.6, §6.7): the
 * properties that make two instances of one component look alike, at a
 * resolution where they agree and a primary and a secondary button do not.
 *
 *   bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1
 *
 * Padding, gap and width are left out on purpose: they vary with size
 * variants and container width, which approximate clustering and variant
 * detection handle; here they would only over-split. Readable rather than
 * hashed, so reports and golden diffs show what differs.
 */
export function styleSignature(style: StyleVector | undefined): string {
  if (!style) return UNSTYLED_SIGNATURE;
  const background =
    style.backgroundImage === 'none' ? coarseColour(style.backgroundColor) : style.backgroundImage;
  return [
    `bg:${background}`,
    `fg:${coarseColour(style.color)}`,
    `bd:${borderKind(style)}`,
    `r:${style.borderRadius}`,
    `sh:${style.boxShadow ? 1 : 0}`,
    `fs:${fontSizeBucket(style.fontSize)}`,
    `fw:${style.fontWeight >= BOLD_WEIGHT ? 7 : 4}`,
    `op:${style.opacity < 1 ? 'dim' : 1}`,
  ].join(' ');
}

/** `none`, `box` (all four sides) or `side` (a rule on some sides: a divider, an underline). */
function borderKind(style: StyleVector): string {
  if (!hasBorder(style)) return 'none';
  return style.borderWidth.every((width) => width > 0) ? 'box' : 'side';
}

function fontSizeBucket(px: number): string {
  return FONT_SIZE_BUCKETS.find(([, below]) => px < below)?.[0] ?? 'xxl';
}
