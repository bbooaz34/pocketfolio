export type Season = 'spring' | 'summer' | 'autumn';

export const SEASONS: Array<{ id: Season; label: string }> = [
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'autumn', label: 'Autumn' },
];

export interface LeafSwatch {
  id: string;
  name: string;
  swatch: string;
  /** dark, mid, light — the crown mixes all three */
  leaf: [string, string, string];
}

/** The six Spring leaf colours: pink, violet, red, orange, blue, pale blue-gray. */
export const LEAF_SWATCHES: LeafSwatch[] = [
  { id: 'pink', name: 'Pink', swatch: '#f2a1bf', leaf: ['#e47fa6', '#ef99ba', '#f7b9d1'] },
  { id: 'violet', name: 'Violet', swatch: '#a884e0', leaf: ['#8c69cf', '#a383de', '#bea4ec'] },
  { id: 'red', name: 'Red', swatch: '#e2574f', leaf: ['#cf4943', '#e05b52', '#ee7b6e'] },
  { id: 'orange', name: 'Orange', swatch: '#f0923c', leaf: ['#e27e2d', '#ef933e', '#f6ac5b'] },
  { id: 'blue', name: 'Blue', swatch: '#5b8ee8', leaf: ['#4a7bd8', '#5f92ea', '#80acf2'] },
  { id: 'mist', name: 'Pale blue-gray', swatch: '#b8c4d2', leaf: ['#9eacbe', '#b3c0cf', '#c9d3de'] },
];

export interface GroundPalette {
  tile: string[];
  mortar: string[];
  rim: string[];
  plinth: string[];
}

export interface ScenePalette {
  key: string;
  season: Season;
  leaf: string[];
  grass: string[];
  blade: string[];
  hedge: string[];
  trunk: string[];
  /** fallen petals / leaves / flowers on the ground; null hides them */
  accent: string[] | null;
  /** olives, acorns, pods, dates, pomegranates, figs; null when the tree bears none */
  fruit: string[] | null;
  /** tiles, mortar, stone rim and plinth; the scene's pale stone when omitted */
  ground?: GroundPalette;
  /** drifting particles in the tree view; null for none */
  particles: { colors: string[]; size: [number, number] } | null;
  /** tint of the soft ambient light, for a seasonal mood */
  sky: string;
}

const TRUNK = ['#4b3429', '#57402f', '#3f2c22'];

export function scenePalette(season: Season, leafId: string): ScenePalette {
  if (season === 'summer') {
    return {
      key: 'summer',
      season,
      leaf: ['#3f8a3c', '#4f9d47', '#68b15a'],
      grass: ['#4a8a3b', '#579846', '#64a551'],
      blade: ['#3f7d34', '#5a9c47', '#75b65d'],
      hedge: ['#356b30', '#3f7838', '#4a843f'],
      trunk: TRUNK,
      accent: null,
      fruit: null,
      particles: null,
      sky: '#fffbef',
    };
  }
  if (season === 'autumn') {
    return {
      key: 'autumn',
      season,
      leaf: ['#e2862b', '#eea03b', '#f5b955'],
      grass: ['#9c9a4e', '#aaa75a', '#b6b067'],
      blade: ['#8f8c43', '#a9a158', '#c0b56c'],
      hedge: ['#b18e3f', '#bf9c4a', '#caa855'],
      trunk: TRUNK,
      accent: ['#d9782a', '#c95f2b', '#e6a03c'],
      fruit: null,
      particles: { colors: ['#e88a2e', '#f2a640', '#d8662c'], size: [0.42, 0.3] },
      sky: '#fff6e8',
    };
  }
  const sw = LEAF_SWATCHES.find((s) => s.id === leafId) ?? LEAF_SWATCHES[0];
  return {
    key: `spring-${sw.id}`,
    season,
    leaf: sw.leaf,
    grass: ['#5e9f46', '#6bae52', '#7cbc60'],
    blade: ['#4f8f3c', '#6fb055', '#8cc76c'],
    hedge: ['#4b8b3b', '#579846', '#63a451'],
    trunk: TRUNK,
    accent: sw.leaf,
    fruit: null,
    particles: { colors: [sw.leaf[1], sw.leaf[2], sw.swatch], size: [0.34, 0.26] },
    sky: '#fff8f4',
  };
}

// ── Colour maths for scan contrast ──

export function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = srgbToLinear(((n >> 16) & 255) / 255);
  const g = srgbToLinear(((n >> 8) & 255) / 255);
  const b = srgbToLinear((n & 255) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Highest relative luminance a dark module's top face may have. The ground
 * tiles sit near 0.88, so this keeps every palette at roughly 4:1 or better —
 * enough for phone cameras even for the pale blue-gray crown.
 */
export const DARK_TOP_LUMINANCE = 0.2;

/** Factor applied to top faces only: light crowns keep pastel sides but get deeper tops. */
export function topFactor(colors: string[]): number {
  const brightest = Math.max(...colors.map(luminance));
  return Math.min(1, DARK_TOP_LUMINANCE / brightest);
}
