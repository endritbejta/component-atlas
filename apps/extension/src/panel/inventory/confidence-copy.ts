import { highShortfall } from '@component-atlas/engine';
import type { Confidence, ConfidenceBand } from '@component-atlas/schema';

export const BAND_COPY: Readonly<Record<ConfidenceBand, string>> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

/**
 * Why a Medium component is not High, in words; null when the band needs no
 * reason. Since engine 0.10 a well-scored component named by a guess is
 * Medium, so "Medium (0.91)" beside a "High (0.82)" reads as a bug unless the
 * panel says that its name, not its score, is what is short.
 */
export function describeHighShortfall({ score, band, inputs }: Confidence): string | null {
  const shortfall = highShortfall(score, inputs.semantic, band);
  if (!shortfall) return null;
  const reasons = [
    shortfall.scoreUnder !== null && `its score is under ${shortfall.scoreUnder.toFixed(2)}`,
    shortfall.name && 'its name is a guess or not its own',
  ].filter((reason) => reason !== false);
  return `Not High: ${reasons.join(', and ')}.`;
}
