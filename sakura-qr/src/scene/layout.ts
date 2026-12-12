import { KIND, type QRMatrix } from '../qr.ts';
import { EMPTY, FRUIT, Grower, hash, LEAF, WOOD } from './grow.ts';
import { SAKURA, type TreeSpec } from './trees.ts';

export { hash } from './grow.ts';

/**
 * Turns one QR matrix into a voxel diorama.
 *
 * Everything is measured in modules: one QR module is one unit wide, the
 * symbol is centred on the origin, the tiled ground's top is y = 0 and +y is up.
 * Module (row r, col c) covers x ∈ [c - N/2, c - N/2 + 1], z ∈ [r - N/2, r - N/2 + 1],
 * so looking straight down with -z at the top of the screen shows the symbol
 * the right way round.
 *
 * The rule that makes the tree scannable from above: every part in DARK_PARTS
 * (crown, trunk, fruit, grass, hedges, petals and flowers) is placed only
 * inside the footprint of a dark module, and every dark module is covered
 * edge to edge by something dark. Light modules keep nothing above their
 * off-white ground tile, at any height.
 */

export const QUIET = 4; // light quiet zone, in modules, on every side
export const RIM = 1.1; // stone rim width around the tiled ground

export type PartName =
  | 'tile'
  | 'mortar'
  | 'rim'
  | 'plinth'
  | 'grass'
  | 'blade'
  | 'hedge'
  | 'leaf'
  | 'trunk'
  | 'fruit'
  | 'accent';

export const PART_NAMES: PartName[] = [
  'plinth',
  'mortar',
  'rim',
  'tile',
  'hedge',
  'grass',
  'blade',
  'accent',
  'trunk',
  'fruit',
  'leaf',
];

/** Parts that read as dark from above, so they may only stand on dark modules. */
export const DARK_PARTS: PartName[] = ['grass', 'blade', 'hedge', 'leaf', 'trunk', 'fruit', 'accent'];

/** Instance stride in PartBuffer.data: centre x, y, z, size x, y, z, rotation about y. */
export const STRIDE = 7;

export interface PartBuffer {
  count: number;
  data: Float32Array;
  shade: Uint8Array;
  /** The module (r * size + c) a dark part stands on; -1 for ground and stone. */
  cell: Int32Array;
}

export interface Layout {
  size: number;
  span: number; // symbol + quiet zone, in modules
  outer: number; // span + both rims
  parts: Record<PartName, PartBuffer>;
  /** Points whose projection must stay in frame (for the orthographic fit). */
  frame: Float32Array;
  canopy: { radius: number; bottom: number; top: number };
  trunkCells: number[];
}

/** How the garden around the tree is laid out (the tree itself comes from a TreeSpec). */
export interface GardenStyle {
  id: string;
  /** Finder and alignment patterns as low dry-stone walls (two courses) around a shrub, instead of clipped hedges. */
  stoneWalls: boolean;
  /** Ground accents are small flowers with a dark eye (accent shade 3), not fallen petals. */
  flowers: boolean;
}

export const SAKURA_GARDEN: GardenStyle = { id: 'sakura', stoneWalls: false, flowers: false };
export const ISRAEL_GARDEN: GardenStyle = { id: 'israel', stoneWalls: true, flowers: true };

class PartBuilder {
  private data: number[] = [];
  private shade: number[] = [];
  private cell: number[] = [];

  push(cx: number, bottom: number, cz: number, sx: number, sy: number, sz: number, rotY: number, shade: number, cell: number) {
    this.data.push(cx, bottom + sy / 2, cz, sx, sy, sz, rotY);
    this.shade.push(shade);
    this.cell.push(cell);
  }

  build(): PartBuffer {
    return {
      count: this.shade.length,
      data: Float32Array.from(this.data),
      shade: Uint8Array.from(this.shade),
      cell: Int32Array.from(this.cell),
    };
  }
}

export function buildLayout(m: QRMatrix, tree: TreeSpec = SAKURA, garden: GardenStyle = SAKURA_GARDEN): Layout {
  const N = m.size;
  const half = N / 2;
  const span = N + 2 * QUIET;
  const outer = span + 2 * RIM;
  const xOf = (c: number) => c - half + 0.5;
  const zOf = (r: number) => r - half + 0.5;
  const idx = (r: number, c: number) => r * N + c;
  const inside = (r: number, c: number) => r >= 0 && c >= 0 && r < N && c < N;

  const b: Record<PartName, PartBuilder> = Object.fromEntries(
    PART_NAMES.map((p) => [p, new PartBuilder()]),
  ) as Record<PartName, PartBuilder>;

  // ── Ground: off-white tiles over a pale mortar bed, a stone rim and a plinth ──
  const TILE = 0.94;
  const TILE_H = 0.24;
  for (let r = -QUIET; r < N + QUIET; r++) {
    for (let c = -QUIET; c < N + QUIET; c++) {
      const h = hash(r, c, 11);
      b.tile.push(xOf(c), -TILE_H, zOf(r), TILE, TILE_H, TILE, 0, h < 0.55 ? 0 : h < 0.85 ? 1 : 2, -1);
    }
  }
  b.mortar.push(0, -1.7, 0, span, 1.7 - 0.1, span, 0, 0, -1);

  const RIM_TOP = 0.2;
  const RIM_BOTTOM = -1.7;
  const rimH = RIM_TOP - RIM_BOTTOM;
  const edge = span / 2 + RIM / 2;
  let seg = 0;
  const runBlocks = (from: number, to: number, place: (center: number, len: number) => void) => {
    let at = from;
    while (to - at > 0.01) {
      let len = 1.6 + hash(seg, 7, 31) * 1.4;
      if (to - at - len < 1.1) len = to - at;
      place(at + len / 2, len - 0.08);
      at += len;
      seg++;
    }
  };
  const lift = () => hash(seg, 3, 37) * 0.08;
  const rimShade = () => Math.floor(hash(seg, 5, 41) * 4);
  runBlocks(-outer / 2, outer / 2, (x, len) => {
    b.rim.push(x, RIM_BOTTOM, -edge, len, rimH + lift(), RIM - 0.08, 0, rimShade(), -1);
  });
  runBlocks(-outer / 2, outer / 2, (x, len) => {
    b.rim.push(x, RIM_BOTTOM, edge, len, rimH + lift(), RIM - 0.08, 0, rimShade(), -1);
  });
  runBlocks(-span / 2, span / 2, (z, len) => {
    b.rim.push(-edge, RIM_BOTTOM, z, RIM - 0.08, rimH + lift(), len, 0, rimShade(), -1);
  });
  runBlocks(-span / 2, span / 2, (z, len) => {
    b.rim.push(edge, RIM_BOTTOM, z, RIM - 0.08, rimH + lift(), len, 0, rimShade(), -1);
  });
  b.plinth.push(0, RIM_BOTTOM - 0.55, 0, outer - 0.7, 0.55, outer - 0.7, 0, 0, -1);

  // ── Where the tree may grow: clear of finder, separator, alignment and format modules ──
  const reservedNear = new Uint8Array(N * N);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const k = m.kind[idx(r, c)];
      if (k === KIND.FINDER || k === KIND.SEPARATOR || k === KIND.ALIGNMENT || k === KIND.FORMAT) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) if (inside(r + dr, c + dc)) reservedNear[idx(r + dr, c + dc)] = 1;
        }
      }
    }
  }

  // ── The tree ──
  const g = new Grower(m, reservedNear);
  tree.grow(g);
  const H = g.H;

  // Voxels, keeping only those with an exposed face (interior ones are never seen).
  const hidden = (r: number, c: number, y: number) => {
    const i = idx(r, c);
    return (
      g.isFull(i, y + 1) &&
      g.isFull(i, y - 1) &&
      inside(r - 1, c) &&
      g.isFull(i - N, y) &&
      inside(r + 1, c) &&
      g.isFull(i + N, y) &&
      inside(r, c - 1) &&
      g.isFull(i - 1, y) &&
      inside(r, c + 1) &&
      g.isFull(i + 1, y)
    );
  };
  const covered = new Uint8Array(N * N); // a full-footprint voxel somewhere in the column
  const leafy = new Uint8Array(N * N); // crown over this module
  const occupied = new Uint8Array(N * N); // anything at all over this module
  const baseWood = new Uint8Array(N * N); // a stem or root stands on this module
  const baseWide = new Uint8Array(N * N); // ...and fills its whole footprint
  const colLo = new Int16Array(N * N).fill(-1);
  const colHi = new Int16Array(N * N).fill(-1);
  const trunkCells: number[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      const o = i * H;
      for (let y = 0; y < H; y++) {
        const mat = g.mat[o + y];
        if (mat === EMPTY) continue;
        occupied[i] = 1;
        if (colLo[i] < 0) colLo[i] = y;
        colHi[i] = y + 1;
        if (g.isFull(i, y)) covered[i] = 1;
        if (mat === LEAF) leafy[i] = 1;
        if (mat === WOOD && y === 0) {
          baseWood[i] = 1;
          if (g.width[o] === 100) baseWide[i] = 1;
          trunkCells.push(i);
        }
        if (g.isFull(i, y) && hidden(r, c, y)) continue;
        const w = g.width[o + y] / 100;
        const hgt = g.height[o + y] / 100;
        if (mat === LEAF) {
          const h = hash(r * 131 + y, c, 5);
          let shade: number;
          if (g.get(i, y + 1) !== LEAF) shade = h < 0.6 ? 2 : 1;
          else if (g.get(i, y - 1) !== LEAF) shade = 0;
          else shade = h < 0.25 ? 0 : h < 0.8 ? 1 : 2;
          b.leaf.push(xOf(c), y, zOf(r), 1, 1, 1, 0, shade, i);
        } else if (mat === WOOD) {
          b.trunk.push(xOf(c), y, zOf(r), w, hgt, w, 0, g.shade[o + y], i);
        } else if (mat === FRUIT) {
          b.fruit.push(xOf(c), y, zOf(r), w, hgt, w, 0, g.shade[o + y], i);
        }
      }
    }
  }
  for (const f of g.loose) b.fruit.push(f.x, f.bottom, f.z, f.sx, f.sy, f.sz, 0, f.shade, f.cell);

  // ── Garden: hedges or stone walls on finder / alignment modules, pixel grass on the other dark modules ──
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      if (!m.dark[i]) continue;
      const k = m.kind[i];
      const h = hash(r, c, 21);
      if (k === KIND.FINDER || k === KIND.ALIGNMENT) {
        const center = k === KIND.FINDER ? isFinderCenter(r, c, N) : isAlignmentCenter(r, c, m);
        const height = k === KIND.FINDER ? (center ? 1.7 : 1.05) : center ? 1.35 : 0.85;
        if (!garden.stoneWalls) {
          b.hedge.push(xOf(c), 0, zOf(r), 1, height + h * 0.08, 1, 0, Math.floor(h * 3), i);
        } else if (!center) {
          // a dry-stone wall: a full lower course and a slightly narrower, uneven upper course
          const low = height * (0.48 + 0.08 * hash(r, c, 25));
          const topW = 0.86 + 0.08 * hash(r, c, 26);
          b.hedge.push(xOf(c), 0, zOf(r), 1, low, 1, 0, Math.floor(h * 3), i);
          b.hedge.push(xOf(c), low, zOf(r), topW, height - low + hash(r, c, 27) * 0.16, topW, 0, Math.floor(hash(r, c, 28) * 3), i);
        } else {
          // a clipped shrub inside the wall
          b.hedge.push(xOf(c), 0, zOf(r), 1, height * 0.82 + h * 0.1, 1, 0, 3 + Math.floor(h * 3), i);
          b.hedge.push(xOf(c), height * 0.82, zOf(r), 0.7, 0.3 + h * 0.12, 0.7, 0, 3 + Math.floor(hash(r, c, 29) * 3), i);
        }
        continue;
      }
      if (baseWood[i] && (covered[i] || baseWide[i])) continue; // a stem or root fills this module
      const underCrown = covered[i] === 1;
      if (underCrown && h > 0.5) {
        maybeAccent(r, c, i, 0, true);
        continue;
      }
      const base = underCrown ? 0.18 + h * 0.1 : 0.26 + hash(r, c, 22) * 0.22;
      b.grass.push(xOf(c), 0, zOf(r), 1, base, 1, 0, Math.floor(hash(r, c, 23) * 3), i);
      if (baseWood[i]) continue; // a thin stem rises from this tuft
      const clear = !occupied[i] || colLo[i] >= 2; // blades stay below anything overhead
      const blades = !clear ? 0 : underCrown ? (h < 0.25 ? 1 : 0) : 2 + Math.floor(hash(r, c, 24) * 3);
      for (let j = 0; j < blades; j++) {
        const ox = (hash(r, c, 30 + j) - 0.5) * 0.62;
        const oz = (hash(r, c, 40 + j) - 0.5) * 0.62;
        const bh = 0.3 + hash(r, c, 50 + j) * 0.65;
        b.blade.push(xOf(c) + ox, base, zOf(r) + oz, 0.19, bh, 0.19, 0, Math.floor(hash(r, c, 60 + j) * 3), i);
      }
      maybeAccent(r, c, i, base, underCrown);
    }
  }

  function maybeAccent(r: number, c: number, i: number, y: number, underCrown: boolean) {
    const h = hash(r, c, 70);
    if (garden.flowers) {
      // anemones: a red flower with a dark eye, out in the sun only
      if (underCrown || h > 0.15) return;
      const ox = (hash(r, c, 71) - 0.5) * 0.3;
      const oz = (hash(r, c, 73) - 0.5) * 0.3;
      const rot = Math.PI / 4 + (hash(r, c, 75) - 0.5) * 0.3;
      b.accent.push(xOf(c) + ox, y + 0.01, zOf(r) + oz, 0.3, 0.07, 0.3, rot, Math.floor(hash(r, c, 77) * 3), i);
      b.accent.push(xOf(c) + ox, y + 0.08, zOf(r) + oz, 0.1, 0.04, 0.1, rot, 3, i);
      return;
    }
    if (h > (underCrown ? 0.55 : 0.16)) return;
    const n = underCrown && h < 0.2 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const ox = (hash(r, c, 71 + j) - 0.5) * 0.36;
      const oz = (hash(r, c, 73 + j) - 0.5) * 0.36;
      const rot = hash(r, c, 75 + j) * Math.PI;
      b.accent.push(xOf(c) + ox, y + 0.005 + j * 0.02, zOf(r) + oz, 0.34, 0.05, 0.26, rot, Math.floor(hash(r, c, 77 + j) * 3), i);
    }
  }

  // ── Framing points: base corners plus the tree's outline ──
  const frame: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      frame.push((sx * outer) / 2, RIM_TOP, (sz * outer) / 2, (sx * outer) / 2, RIM_BOTTOM - 0.55, (sz * outer) / 2);
    }
  }
  let crownRadius = 0;
  let crownTop = 0;
  let crownBottom = Infinity;
  for (let i = 0; i < N * N; i++) {
    if (colHi[i] < 0) continue;
    const x = xOf(i % N);
    const z = zOf(Math.floor(i / N));
    for (const dx of [-0.5, 0.5]) {
      for (const dz of [-0.5, 0.5]) frame.push(x + dx, colHi[i], z + dz, x + dx, colLo[i], z + dz);
    }
    if (!leafy[i]) continue;
    crownRadius = Math.max(crownRadius, Math.hypot(x, z) + 0.7);
    crownTop = Math.max(crownTop, colHi[i]);
    crownBottom = Math.min(crownBottom, colLo[i]);
  }

  const parts = Object.fromEntries(PART_NAMES.map((p) => [p, b[p].build()])) as Record<PartName, PartBuffer>;
  return {
    size: N,
    span,
    outer,
    parts,
    frame: Float32Array.from(frame),
    canopy: { radius: crownRadius, bottom: crownBottom === Infinity ? 0 : crownBottom, top: crownTop },
    trunkCells,
  };
}

function isFinderCenter(r: number, c: number, N: number): boolean {
  const lr = r < 7 ? r : r - (N - 7);
  const lc = c < 7 ? c : c - (N - 7);
  return lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
}

function isAlignmentCenter(r: number, c: number, m: QRMatrix): boolean {
  // The centre module of an alignment pattern is the dark one whose four neighbours are light.
  const N = m.size;
  const light = (rr: number, cc: number) => m.dark[rr * N + cc] === 0;
  return light(r - 1, c) && light(r + 1, c) && light(r, c - 1) && light(r, c + 1);
}
