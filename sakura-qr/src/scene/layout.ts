import { KIND, type QRMatrix } from '../qr.ts';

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
 * (crown, trunk, branches, grass, hedges, fallen petals) is placed only inside
 * the footprint of a dark module. Light modules keep nothing above their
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
  'leaf',
];

/** Parts that read as dark from above, so they may only stand on dark modules. */
export const DARK_PARTS: PartName[] = ['grass', 'blade', 'hedge', 'leaf', 'trunk', 'accent'];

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

/** Small deterministic hash → [0, 1). Same matrix, same tree. */
export function hash(a: number, b: number, salt: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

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

interface Blob {
  x: number;
  z: number;
  radius: number;
  y: number;
  up: number;
  down: number;
}

export function buildLayout(m: QRMatrix): Layout {
  const N = m.size;
  const half = N / 2;
  const span = N + 2 * QUIET;
  const outer = span + 2 * RIM;
  const xOf = (c: number) => c - half + 0.5;
  const zOf = (r: number) => r - half + 0.5;
  const idx = (r: number, c: number) => r * N + c;
  const inside = (r: number, c: number) => r >= 0 && c >= 0 && r < N && c < N;
  const isDark = (r: number, c: number) => inside(r, c) && m.dark[idx(r, c)] === 1;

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

  // ── Where the crown may grow: clear of finder, separator, alignment and format modules ──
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

  // ── Crown: a cluster of ellipsoid blobs, sampled only on dark modules ──
  // A broad sakura crown: one dome, a ring of drooping clumps and a few clumps on top.
  const blobs: Blob[] = [{ x: 0, z: 0, radius: 0.31 * N, y: 0.6 * N, up: 0.27 * N, down: 0.16 * N }];
  const RING = 8;
  for (let i = 0; i < RING; i++) {
    const h1 = hash(i, 1, 91);
    const h2 = hash(i, 2, 91);
    const a = (i / RING) * Math.PI * 2 + 0.35 + (h1 - 0.5) * 0.45;
    const d = N * (0.21 + 0.03 * h2);
    blobs.push({
      x: Math.cos(a) * d,
      z: Math.sin(a) * d,
      radius: N * (0.15 + 0.04 * h1),
      y: N * (0.55 + 0.1 * h2),
      up: N * (0.12 + 0.07 * h1),
      down: N * (0.09 + 0.04 * h2),
    });
  }
  for (let i = 0; i < 3; i++) {
    const h1 = hash(i, 3, 93);
    const a = (i / 3) * Math.PI * 2 + 1.1 + h1;
    blobs.push({
      x: Math.cos(a) * N * 0.13,
      z: Math.sin(a) * N * 0.13,
      radius: N * (0.15 + 0.03 * h1),
      y: N * 0.76,
      up: N * (0.12 + 0.04 * h1),
      down: N * 0.05,
    });
  }
  const colTop = new Int16Array(N * N).fill(-1);
  const colBot = new Int16Array(N * N).fill(-1);
  let crownRadius = 0;
  let crownTop = 0;
  let crownBottom = Infinity;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      if (!m.dark[i] || reservedNear[i]) continue;
      const k = m.kind[i];
      if (k !== KIND.DATA && k !== KIND.TIMING) continue;
      const x = xOf(c);
      const z = zOf(r);
      let top = -Infinity;
      let bot = Infinity;
      for (const bl of blobs) {
        const d2 = ((x - bl.x) ** 2 + (z - bl.z) ** 2) / bl.radius ** 2;
        if (d2 >= 1) continue;
        const s = Math.sqrt(1 - d2);
        top = Math.max(top, bl.y + bl.up * s);
        bot = Math.min(bot, bl.y - bl.down * s);
      }
      if (top === -Infinity) continue;
      let t = Math.round(top + (hash(r, c, 3) - 0.5) * 1.6);
      let bo = Math.round(bot + (hash(r, c, 4) - 0.5) * 1.4);
      if (t - bo < 1) t = bo + 1;
      bo = Math.max(bo, 2);
      if (t <= bo) t = bo + 1;
      colTop[i] = t;
      colBot[i] = bo;
      crownRadius = Math.max(crownRadius, Math.hypot(x, z) + 0.7);
      crownTop = Math.max(crownTop, t);
      crownBottom = Math.min(crownBottom, bo);
    }
  }

  // Leaf voxels, keeping only those with an exposed face (interior ones are never seen).
  const H = crownTop + 2;
  const occ = new Uint8Array(N * N * H);
  const at = (r: number, c: number, y: number) =>
    inside(r, c) && y >= 0 && y < H ? occ[(r * N + c) * H + y] : 0;
  for (let i = 0; i < N * N; i++) {
    if (colTop[i] < 0) continue;
    for (let y = colBot[i]; y < colTop[i]; y++) occ[i * H + y] = 1;
  }
  const LEAF = 1; // full module: neighbouring crown cubes meet, so no pale seams from above
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      if (colTop[i] < 0) continue;
      for (let y = colBot[i]; y < colTop[i]; y++) {
        const hidden =
          at(r - 1, c, y) && at(r + 1, c, y) && at(r, c - 1, y) && at(r, c + 1, y) && at(r, c, y - 1) && at(r, c, y + 1);
        if (hidden) continue;
        const h = hash(r * 131 + y, c, 5);
        let shade: number;
        if (y === colTop[i] - 1) shade = h < 0.6 ? 2 : 1;
        else if (y === colBot[i]) shade = 0;
        else shade = h < 0.25 ? 0 : h < 0.8 ? 1 : 2;
        b.leaf.push(xOf(c), y, zOf(r), LEAF, LEAF, LEAF, 0, shade, i);
      }
    }
  }

  // ── Trunk: a stepped, tapering stack on the dark modules nearest the centre ──
  const crownCells: Array<{ i: number; r: number; c: number; d: number }> = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      if (colTop[i] >= 0) crownCells.push({ i, r, c, d: Math.hypot(xOf(c), zOf(r)) });
    }
  }
  crownCells.sort((a, b2) => a.d - b2.d);
  const trunk = new Set<number>();
  const roots = new Set<number>();
  if (crownCells.length) {
    const seed = crownCells[0];
    let reach = Math.max(1.7, 0.06 * N);
    let core: number[] = [];
    for (let attempt = 0; attempt < 4 && core.length < 4; attempt++, reach += 0.6) {
      core = grow(seed.r, seed.c, (r, c) => colTop[idx(r, c)] >= 0 && Math.hypot(xOf(c) - xOf(seed.c), zOf(r) - zOf(seed.r)) <= reach);
    }
    core.forEach((i) => trunk.add(i));
    const cr = core.reduce((s, i) => s + Math.floor(i / N), 0) / core.length;
    const cc = core.reduce((s, i) => s + (i % N), 0) / core.length;
    const rootCells = grow(seed.r, seed.c, (r, c) => isDark(r, c) && Math.hypot(c - cc, r - cr) <= Math.max(3.2, 0.1 * N));
    rootCells.forEach((i) => {
      if (!trunk.has(i)) roots.add(i);
    });

    const dist = (i: number) => Math.hypot((i % N) - cc, Math.floor(i / N) - cr);
    const sorted = [...trunk].sort((a, c2) => dist(a) - dist(c2));
    const inner = new Set(sorted.slice(0, Math.max(2, Math.ceil(sorted.length * 0.5))));
    for (const i of trunk) {
      const r = Math.floor(i / N);
      const c = i % N;
      const reachTop = inner.has(i) ? colBot[i] : Math.max(2, Math.round(colBot[i] * (0.45 + 0.15 * hash(r, c, 8))));
      for (let y = 0; y < reachTop; y++) {
        const w = colTop[i] >= 0 ? 0.92 : 1;
        b.trunk.push(xOf(c), y, zOf(r), w, 1, w, 0, Math.floor(hash(r * 7 + y, c, 9) * 3), i);
      }
    }
    for (const i of roots) {
      const r = Math.floor(i / N);
      const c = i % N;
      const near = dist(i) < 2.3;
      const hgt = near ? 2 : 1;
      for (let y = 0; y < hgt; y++) {
        const w = colTop[i] >= 0 ? 0.92 : 1;
        b.trunk.push(xOf(c), y, zOf(r), w, y === hgt - 1 && !near ? 0.7 : 1, w, 0, Math.floor(hash(r, c * 3 + y, 10) * 3), i);
      }
    }

    // Branches climb outward one module per layer, but only across dark modules.
    const BR = 5;
    for (let j = 0; j < BR; j++) {
      const ang = (j / BR) * Math.PI * 2 + 0.6 + (hash(j, 4, 12) - 0.5) * 0.6;
      const dir = [Math.cos(ang), Math.sin(ang)];
      let best = sorted[0];
      let bestDot = -Infinity;
      for (const i of inner) {
        const dot = ((i % N) - cc) * dir[0] + (Math.floor(i / N) - cr) * dir[1];
        if (dot > bestDot) {
          bestDot = dot;
          best = i;
        }
      }
      let r = Math.floor(best / N);
      let c = best % N;
      let y = Math.max(2, Math.floor(colBot[best] * (0.5 + 0.25 * hash(j, 5, 12))));
      for (let step = 0; step < 12; step++) {
        let next = -1;
        let nextDot = 0.25;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            if (!isDark(r + dr, c + dc)) continue;
            const len = Math.hypot(dr, dc);
            const dot = (dc * dir[0] + dr * dir[1]) / len;
            if (dot > nextDot) {
              nextDot = dot;
              next = idx(r + dr, c + dc);
            }
          }
        }
        if (next < 0) break;
        r = Math.floor(next / N);
        c = next % N;
        y += 1;
        if (colBot[next] < 0) break; // only under the crown, where a full crown column covers it
        if (y >= colBot[next]) break; // reached the crown
        b.trunk.push(xOf(c), y, zOf(r), 0.72, 1, 0.72, 0, Math.floor(hash(r, c, 13 + j) * 3), next);
      }
    }
  }

  // ── Garden: hedges on finder / alignment modules, pixel grass on the other dark modules ──
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = idx(r, c);
      if (!m.dark[i]) continue;
      const k = m.kind[i];
      const h = hash(r, c, 21);
      if (k === KIND.FINDER || k === KIND.ALIGNMENT) {
        const center = k === KIND.FINDER ? isFinderCenter(r, c, N) : isAlignmentCenter(r, c, m);
        const height = k === KIND.FINDER ? (center ? 1.7 : 1.05) : center ? 1.35 : 0.85;
        b.hedge.push(xOf(c), 0, zOf(r), 1, height + h * 0.08, 1, 0, Math.floor(h * 3), i);
        continue;
      }
      if (trunk.has(i) || roots.has(i)) continue;
      const underCrown = colTop[i] >= 0;
      if (underCrown && h > 0.5) {
        maybeAccent(r, c, i, 0, true);
        continue;
      }
      const base = underCrown ? 0.18 + h * 0.1 : 0.26 + hash(r, c, 22) * 0.22;
      b.grass.push(xOf(c), 0, zOf(r), 1, base, 1, 0, Math.floor(hash(r, c, 23) * 3), i);
      const blades = underCrown ? (h < 0.25 ? 1 : 0) : 2 + Math.floor(hash(r, c, 24) * 3);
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
    if (h > (underCrown ? 0.55 : 0.16)) return;
    const n = underCrown && h < 0.2 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const ox = (hash(r, c, 71 + j) - 0.5) * 0.36;
      const oz = (hash(r, c, 73 + j) - 0.5) * 0.36;
      const rot = hash(r, c, 75 + j) * Math.PI;
      b.accent.push(xOf(c) + ox, y + 0.005 + j * 0.02, zOf(r) + oz, 0.34, 0.05, 0.26, rot, Math.floor(hash(r, c, 77 + j) * 3), i);
    }
  }

  function grow(r0: number, c0: number, ok: (r: number, c: number) => boolean): number[] {
    const seen = new Set<number>([idx(r0, c0)]);
    const queue = [[r0, c0]];
    while (queue.length) {
      const [r, c] = queue.pop()!;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc2 = c + dc;
          if (!inside(rr, cc2) || seen.has(idx(rr, cc2)) || !ok(rr, cc2)) continue;
          seen.add(idx(rr, cc2));
          queue.push([rr, cc2]);
        }
      }
    }
    return [...seen];
  }

  // ── Framing points: base corners plus the crown's outline ──
  const frame: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      frame.push(sx * outer / 2, RIM_TOP, sz * outer / 2, sx * outer / 2, RIM_BOTTOM - 0.55, sz * outer / 2);
    }
  }
  for (let i = 0; i < N * N; i++) {
    if (colTop[i] < 0) continue;
    const x = xOf(i % N);
    const z = zOf(Math.floor(i / N));
    for (const dx of [-0.5, 0.5]) {
      for (const dz of [-0.5, 0.5]) frame.push(x + dx, colTop[i], z + dz, x + dx, colBot[i], z + dz);
    }
  }

  const parts = Object.fromEntries(PART_NAMES.map((p) => [p, b[p].build()])) as Record<PartName, PartBuffer>;
  return {
    size: N,
    span,
    outer,
    parts,
    frame: Float32Array.from(frame),
    canopy: { radius: crownRadius, bottom: crownBottom === Infinity ? 0 : crownBottom, top: crownTop },
    trunkCells: [...trunk],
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
