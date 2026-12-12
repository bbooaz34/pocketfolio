import type { GroundPalette, ScenePalette } from '../palettes.ts';
import { ALMOND, CAROB, CYPRESS, DATE_PALM, FIG, OAK, OLIVE, POMEGRANATE, type TreeSpec } from '../scene/trees.ts';

export type SpeciesId = 'olive' | 'oak' | 'almond' | 'carob' | 'palm' | 'cypress' | 'pomegranate' | 'fig';

export interface Species {
  id: SpeciesId;
  /** short name for the picker */
  name: string;
  /** full Hebrew common name */
  fullName: string;
  latin: string;
  fact: string;
  tree: TreeSpec;
  leaf: string[];
  trunk: string[];
  fruit: string[] | null;
  particles: ScenePalette['particles'];
}

export const SPECIES: Species[] = [
  {
    id: 'olive',
    name: 'זית',
    fullName: 'זית אירופי',
    latin: 'Olea europaea',
    fact: 'משבעת המינים, חי מאות ואלפי שנים',
    tree: OLIVE,
    leaf: ['#66774f', '#7e8f64', '#99a77f'],
    trunk: ['#6d6357', '#7e7366', '#5c544a'],
    fruit: ['#2f2633', '#3d3141', '#5d6b33'],
    particles: null,
  },
  {
    id: 'oak',
    name: 'אלון',
    fullName: 'אלון מצוי',
    latin: 'Quercus calliprinos',
    fact: 'העץ השולט בחורש הים־תיכוני',
    tree: OAK,
    leaf: ['#36532a', '#446334', '#537541'],
    trunk: ['#4e3b2c', '#5c4634', '#433226'],
    fruit: ['#7a5128', '#8c6032', '#5e3d1f'],
    particles: null,
  },
  {
    id: 'almond',
    name: 'שקדיה',
    fullName: 'שקד מצוי',
    latin: 'Prunus dulcis',
    fact: 'פורחת ראשונה, לקראת ט״ו בשבט',
    tree: ALMOND,
    leaf: ['#e9adc0', '#f2c6d3', '#f9dee6'],
    trunk: ['#3f2f2a', '#4a3830', '#352823'],
    fruit: null,
    particles: { colors: ['#f2c6d3', '#f9dee6', '#fbeef2'], size: [0.3, 0.24] },
  },
  {
    id: 'carob',
    name: 'חרוב',
    fullName: 'חרוב מצוי',
    latin: 'Ceratonia siliqua',
    fact: 'ירוק־עד, תרמיליו מבשילים בקיץ',
    tree: CAROB,
    leaf: ['#2c4625', '#37552d', '#466737'],
    trunk: ['#5a4a3c', '#6a5747', '#4b3d31'],
    fruit: ['#3f2618', '#4f3020', '#5f3a24'],
    particles: null,
  },
  {
    id: 'palm',
    name: 'תמר',
    fullName: 'תמר מצוי',
    latin: 'Phoenix dactylifera',
    fact: 'משבעת המינים, נותן פרי במדבר',
    tree: DATE_PALM,
    leaf: ['#557636', '#678a41', '#7f9f52'],
    trunk: ['#7c6244', '#8e7350', '#6a523a'],
    fruit: ['#b8641c', '#cf7a24', '#9a4c18'],
    particles: null,
  },
  {
    id: 'cypress',
    name: 'ברוש',
    fullName: 'ברוש מצוי',
    latin: 'Cupressus sempervirens',
    fact: 'צר ותמיר, שומר על השבילים',
    tree: CYPRESS,
    leaf: ['#2b4a32', '#355a3b', '#436a46'],
    trunk: ['#4b3a2e', '#584436', '#3f3027'],
    fruit: null,
    particles: null,
  },
  {
    id: 'pomegranate',
    name: 'רימון',
    fullName: 'רימון מצוי',
    latin: 'Punica granatum',
    fact: 'משבעת המינים, מבשיל לקראת ראש השנה',
    tree: POMEGRANATE,
    leaf: ['#4a772b', '#5a8a35', '#6c9c41'],
    trunk: ['#6a5a4a', '#7a6a58', '#5a4b3d'],
    fruit: ['#b3242a', '#c8352d', '#9c1d29'],
    particles: null,
  },
  {
    id: 'fig',
    name: 'תאנה',
    fullName: 'תאנה מצויה',
    latin: 'Ficus carica',
    fact: 'משבעת המינים, עלים רחבים וצל',
    tree: FIG,
    leaf: ['#578636', '#699841', '#7fac50'],
    trunk: ['#8f8a80', '#a09a8f', '#7e796f'],
    fruit: ['#5a2848', '#6e3358', '#47203a'],
    particles: null,
  },
];

/** Jerusalem stone underfoot and a golden limestone rim. */
export const ISRAEL_GROUND: GroundPalette = {
  tile: ['#f4ecdc', '#efe6d4', '#f7f1e5'],
  mortar: ['#e4d8c2'],
  rim: ['#dcc69b', '#d1ba8c', '#e2d0aa', '#c8ae7f'],
  plinth: ['#b49a72'],
};

export function speciesById(id: string): Species {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}

/**
 * The garden is the same for every tree: wild grass with a few dry golden
 * blades, red anemones, basalt dry-stone walls with rosemary inside them
 * around the finder patterns.
 */
export function israelPalette(id: SpeciesId): ScenePalette {
  const sp = speciesById(id);
  return {
    key: `il-${sp.id}`,
    season: 'spring',
    leaf: sp.leaf,
    grass: ['#6b8c3e', '#7a9b49', '#88a854'],
    blade: ['#5f8536', '#86a24c', '#c2a65a'],
    // basalt for the walls (shades 0–2), deep rosemary green for the shrubs inside them (3–5):
    // the centre of a finder pattern must be as dark as its ring, or scanners lose it
    hedge: ['#3c3b39', '#474643', '#52504c', '#344f2f', '#3d5a36', '#47653e'],
    trunk: sp.trunk,
    // anemone reds (0–2) and their dark eye (3), all dark enough to scan as they are
    accent: ['#d3242c', '#bf1e2d', '#dc3236', '#2b1d22'],
    fruit: sp.fruit,
    particles: sp.particles,
    sky: '#fff7ea',
    ground: ISRAEL_GROUND,
  };
}
