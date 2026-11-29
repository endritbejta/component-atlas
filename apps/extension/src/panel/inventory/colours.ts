/**
 * One colour per component, by its position in the analysis. Golden-angle hue
 * steps keep neighbours far apart on the colour wheel, so X-ray outlines of
 * adjacent components stay distinguishable; saturation and lightness are fixed to
 * read on light and dark pages alike. Hex, because that is what the overlay
 * accepts on the wire.
 */
export function componentColour(index: number): string {
  const hue = (index * 137.508) % 360;
  return hslToHex(hue, 0.85, 0.5);
}

/** CSS Color 4's HSL-to-RGB conversion. */
function hslToHex(hue: number, saturation: number, lightness: number): string {
  const amplitude = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
