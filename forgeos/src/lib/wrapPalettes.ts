// Colour palettes for every Wrap (one workout, the week, the month). 'auto'
// keeps each wrap's own colours (a PR day gold, a run teal, a month its own
// hue); any other choice paints every wrap in that palette, on screen and on
// the shared image alike. All palettes carry white type, so each one keeps the
// `from` stop no lighter than ~55% and the `to` stop near-black.

export interface WrapPalette {
  from: string;
  via: string;
  to: string;
  glow: string;
}

export type WrapPaletteId =
  | 'auto'
  | 'sunset'
  | 'ocean'
  | 'neon'
  | 'forest'
  | 'ember'
  | 'aurora'
  | 'candy'
  | 'gold'
  | 'berry'
  | 'citrus'
  | 'ice'
  | 'midnight'
  | 'mono';

export interface NamedPalette {
  id: Exclude<WrapPaletteId, 'auto'>;
  /** English name; the UI passes it through t(). */
  name: string;
  palette: WrapPalette;
}

const p = (from: string, via: string, to: string, glow: string): WrapPalette => ({ from, via, to, glow });

export const WRAP_PALETTES: readonly NamedPalette[] = [
  { id: 'sunset', name: 'Sunset', palette: p('hsl(18 92% 55%)', 'hsl(335 70% 34%)', 'hsl(275 70% 12%)', 'hsl(35 100% 65%)') },
  { id: 'ocean', name: 'Ocean', palette: p('hsl(195 90% 45%)', 'hsl(220 75% 30%)', 'hsl(230 70% 10%)', 'hsl(185 95% 60%)') },
  { id: 'neon', name: 'Neon', palette: p('hsl(300 90% 52%)', 'hsl(255 80% 32%)', 'hsl(240 80% 9%)', 'hsl(180 100% 60%)') },
  { id: 'forest', name: 'Forest', palette: p('hsl(145 60% 40%)', 'hsl(165 60% 22%)', 'hsl(180 60% 8%)', 'hsl(95 80% 60%)') },
  { id: 'ember', name: 'Ember', palette: p('hsl(5 85% 50%)', 'hsl(20 80% 26%)', 'hsl(10 60% 8%)', 'hsl(40 100% 60%)') },
  { id: 'aurora', name: 'Aurora', palette: p('hsl(165 80% 42%)', 'hsl(260 60% 32%)', 'hsl(250 70% 10%)', 'hsl(130 90% 65%)') },
  { id: 'candy', name: 'Candy', palette: p('hsl(330 90% 60%)', 'hsl(285 65% 38%)', 'hsl(260 60% 14%)', 'hsl(200 100% 75%)') },
  { id: 'gold', name: 'Gold', palette: p('hsl(43 90% 50%)', 'hsl(28 70% 27%)', 'hsl(20 55% 9%)', 'hsl(50 100% 65%)') },
  { id: 'berry', name: 'Berry', palette: p('hsl(345 75% 48%)', 'hsl(310 55% 26%)', 'hsl(290 50% 9%)', 'hsl(355 100% 70%)') },
  { id: 'citrus', name: 'Citrus', palette: p('hsl(80 75% 42%)', 'hsl(40 85% 32%)', 'hsl(25 70% 10%)', 'hsl(60 100% 60%)') },
  { id: 'ice', name: 'Ice', palette: p('hsl(205 70% 55%)', 'hsl(215 45% 30%)', 'hsl(220 40% 10%)', 'hsl(190 100% 85%)') },
  { id: 'midnight', name: 'Midnight', palette: p('hsl(235 55% 42%)', 'hsl(245 50% 20%)', 'hsl(240 50% 6%)', 'hsl(265 90% 70%)') },
  { id: 'mono', name: 'Mono', palette: p('hsl(0 0% 42%)', 'hsl(0 0% 20%)', 'hsl(0 0% 5%)', 'hsl(0 0% 85%)') },
];

export const WRAP_PALETTE_IDS: readonly WrapPaletteId[] = ['auto', ...WRAP_PALETTES.map((x) => x.id)];

export function isWrapPaletteId(v: unknown): v is WrapPaletteId {
  return typeof v === 'string' && (WRAP_PALETTE_IDS as readonly string[]).includes(v);
}

/** The palette a wrap paints with: its own (`auto`) unless the user picked one. */
export function resolvePalette(id: WrapPaletteId | undefined, auto: WrapPalette): WrapPalette {
  if (!id || id === 'auto') return auto;
  return WRAP_PALETTES.find((x) => x.id === id)?.palette ?? auto;
}

/** A wrap's own colours from two hues: the same recipe the workout Wrap uses. */
export function paletteFromHues(h1: number, h2: number): WrapPalette {
  const a = ((h1 % 360) + 360) % 360;
  const b = ((h2 % 360) + 360) % 360;
  return {
    from: `hsl(${a} 85% 52%)`,
    // Through the second hue, not their average: gold and magenta must not meet in teal.
    via: `hsl(${b} 70% 30%)`,
    to: `hsl(${b} 75% 12%)`,
    glow: `hsl(${a} 95% 65%)`,
  };
}

/** CSS background for a palette, as the story screens paint it. */
export function paletteGradient(pal: WrapPalette): string {
  return `linear-gradient(160deg, ${pal.from}, ${pal.via} 55%, ${pal.to})`;
}
