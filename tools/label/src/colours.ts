/** A distinct, stable colour per component position: golden-angle hues stay apart for dozens of components. */
export const componentColour = (index: number, alpha = 1): string =>
  `hsl(${Math.round((index * 137.508) % 360)} 80% 50% / ${alpha})`;

/** Atom overlay colour, from the atom id so it is stable across reloads. */
export const atomColour = (id: string): string => `hsl(${parseInt(id.slice(0, 6), 16) % 360} 90% 60% / 0.9)`;
