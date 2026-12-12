import { KIND, type QRMatrix } from '../qr.ts';

/**
 * Building blocks for growing a tree on a QR matrix.
 *
 * A tree is grown into a voxel grid, one column per QR module and one layer
 * per module of height. Crown, wood and fruit may only go into columns of
 * dark modules: `okCell` (dark data / timing modules clear of the function
 * patterns) for crowns and stems, `rootCell` (any dark module that is not a
 * hedge) for the bottom layers of stems and roots. Light modules stay empty at
 * every height, which is what makes the top view read as the code.
 */

/** Small deterministic hash → [0, 1). Same matrix, same tree. */
export function hash(a: number, b: number, salt: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const EMPTY = 0;
export const LEAF = 1;
export const WOOD = 2;
export const FRUIT = 3;

export interface Blob {
  x: number;
  z: number;
  radius: number;
  y: number;
  up: number;
  down: number;
}

/** A part placed freely inside one module (hanging fruit), not on the grid. */
export interface LooseVoxel {
  x: number;
  bottom: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  shade: number;
  cell: number;
}

export interface StemOptions {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0?: number;
  /** the stem stops below this layer, or earlier where the crown swallows it */
  y1: number;
  /** radius, in modules, of the stem's cross-section at the base and at the top */
  r0: number;
  r1: number;
  /** footprint of each wood voxel at the base and at the top (1 = the whole module) */
  w0?: number;
  w1?: number;
  /** above 1 the stem stays upright low down and leans late */
  curve?: number;
  /** sideways meander, in modules */
  wobble?: number;
  salt: number;
  shade?: (y: number, cell: number) => number;
  /** keep growing inside the crown, filling its hollows with branches */
  through?: boolean;
}

export class Grower {
  readonly N: number;
  readonly H: number;
  readonly mat: Uint8Array;
  readonly shade: Uint8Array;
  /** footprint and height of each voxel, in percent of a module */
  readonly width: Uint8Array;
  readonly height: Uint8Array;
  readonly loose: LooseVoxel[] = [];
  readonly okCell: Uint8Array;
  readonly rootCell: Uint8Array;
  readonly m: QRMatrix;

  constructor(m: QRMatrix, reservedNear: Uint8Array) {
    this.m = m;
    const N = (this.N = m.size);
    this.H = Math.ceil(N * 1.15) + 8;
    const n = N * N * this.H;
    this.mat = new Uint8Array(n);
    this.shade = new Uint8Array(n);
    this.width = new Uint8Array(n);
    this.height = new Uint8Array(n);
    this.okCell = new Uint8Array(N * N);
    this.rootCell = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) {
      if (!m.dark[i]) continue;
      const k = m.kind[i];
      this.okCell[i] = !reservedNear[i] && (k === KIND.DATA || k === KIND.TIMING) ? 1 : 0;
      this.rootCell[i] = k !== KIND.FINDER && k !== KIND.ALIGNMENT ? 1 : 0;
    }
  }

  xOf(c: number) {
    return c - this.N / 2 + 0.5;
  }

  zOf(r: number) {
    return r - this.N / 2 + 0.5;
  }

  inside(r: number, c: number) {
    return r >= 0 && c >= 0 && r < this.N && c < this.N;
  }

  dark(r: number, c: number) {
    return this.inside(r, c) && this.m.dark[r * this.N + c] === 1;
  }

  get(i: number, y: number): number {
    return y >= 0 && y < this.H ? this.mat[i * this.H + y] : EMPTY;
  }

  /** A voxel that fills its whole module: it hides its neighbours' faces and covers the module from above. */
  isFull(i: number, y: number): boolean {
    if (y < 0 || y >= this.H) return false;
    const k = i * this.H + y;
    return this.mat[k] !== EMPTY && this.width[k] === 100 && this.height[k] === 100;
  }

  /** Places a voxel in an empty slot. The top layer stays free so every column has open sky. */
  put(i: number, y: number, mat: number, w = 1, h = 1, shade = 0): boolean {
    if (y < 0 || y >= this.H - 1) return false;
    const k = i * this.H + y;
    if (this.mat[k] !== EMPTY) return false;
    this.mat[k] = mat;
    this.width[k] = Math.round(w * 100);
    this.height[k] = Math.round(h * 100);
    this.shade[k] = shade;
    return true;
  }

  fillLeaf(i: number, from: number, to: number) {
    for (let y = from; y < to; y++) this.put(i, y, LEAF);
  }

  /** Lowest voxel and one past the highest voxel of a material in every column (-1 if none). */
  columns(mat = LEAF): { top: Int16Array; bot: Int16Array } {
    const { N, H } = this;
    const top = new Int16Array(N * N).fill(-1);
    const bot = new Int16Array(N * N).fill(-1);
    for (let i = 0; i < N * N; i++) {
      const o = i * H;
      for (let y = 0; y < H; y++) {
        if (this.mat[o + y] !== mat) continue;
        if (bot[i] < 0) bot[i] = y;
        top[i] = y + 1;
      }
    }
    return { top, bot };
  }

  /** Cells whose centre lies within `r` of (x, z). */
  within(x: number, z: number, r: number, allowed: Uint8Array): number[] {
    const { N } = this;
    const out: number[] = [];
    const r0 = Math.max(0, Math.floor(z + N / 2 - r - 0.5));
    const r1 = Math.min(N - 1, Math.ceil(z + N / 2 + r - 0.5));
    const c0 = Math.max(0, Math.floor(x + N / 2 - r - 0.5));
    const c1 = Math.min(N - 1, Math.ceil(x + N / 2 + r - 0.5));
    for (let rr = r0; rr <= r1; rr++) {
      for (let cc = c0; cc <= c1; cc++) {
        const i = rr * N + cc;
        if (allowed[i] && Math.hypot(this.xOf(cc) - x, this.zOf(rr) - z) <= r) out.push(i);
      }
    }
    return out;
  }

  private touches(i: number, set: number[]): boolean {
    const r = Math.floor(i / this.N);
    const c = i % this.N;
    return set.some((j) => Math.abs(Math.floor(j / this.N) - r) <= 1 && Math.abs((j % this.N) - c) <= 1);
  }

  private around(set: number[], allowed: Uint8Array): number[] {
    const { N } = this;
    const out = new Set<number>();
    for (const j of set) {
      const r = Math.floor(j / N);
      const c = j % N;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (this.inside(r + dr, c + dc) && allowed[(r + dr) * N + c + dc]) out.add((r + dr) * N + c + dc);
        }
      }
    }
    return [...out];
  }

  nearest(pool: number[], x: number, z: number): number {
    let best = pool[0];
    let bestD = Infinity;
    for (const i of pool) {
      const d = Math.hypot(this.xOf(i % this.N) - x, this.zOf(Math.floor(i / this.N)) - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * The centre of a dark module near (x, z) with the most crown-ready modules
   * within `radius`: narrow trees (cypress, palm head) sit where the code is
   * densest, so they read as one solid shape.
   */
  bestCentre(x: number, z: number, radius: number, search: number): { x: number; z: number; cell: number } {
    let best = { x, z, cell: -1 };
    let bestScore = -Infinity;
    for (const i of this.within(x, z, search, this.okCell)) {
      const cx = this.xOf(i % this.N);
      const cz = this.zOf(Math.floor(i / this.N));
      const score = this.within(cx, cz, radius, this.okCell).length - 0.15 * Math.hypot(cx - x, cz - z);
      if (score > bestScore) {
        bestScore = score;
        best = { x: cx, z: cz, cell: i };
      }
    }
    return best;
  }

  /**
   * Crown from ellipsoid blobs, sampled only on crown-ready modules.
   * merge: each column spans from the lowest to the highest blob over it (one
   * dense crown). Otherwise each blob fills its own span, so clumps at
   * different heights stay apart (layered olive, airy almond).
   */
  blobs(list: Blob[], o: { merge?: boolean; density?: number; holes?: number; minBottom?: number; salt?: number } = {}) {
    const { N } = this;
    const merge = o.merge ?? true;
    const minBottom = o.minBottom ?? 2;
    const salt = o.salt ?? 0;
    const span = (top: number, bot: number, s1: number, s2: number, i: number) => {
      const r = Math.floor(i / N);
      const c = i % N;
      let t = Math.round(top + (hash(r, c, s1) - 0.5) * 1.6);
      let bo = Math.round(bot + (hash(r, c, s2) - 0.5) * 1.4);
      if (t - bo < 1) t = bo + 1;
      bo = Math.max(bo, minBottom);
      if (t <= bo) t = bo + 1;
      if (!o.holes) {
        this.fillLeaf(i, bo, t);
        return;
      }
      // an airy crown: hollows inside the column, but its top and bottom stay
      for (let y = bo; y < t; y++) {
        if (y > bo && y < t - 1 && hash(i, y, 700 + salt) < o.holes) continue;
        this.put(i, y, LEAF);
      }
    };
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = r * N + c;
        if (!this.okCell[i]) continue;
        if (o.density !== undefined && hash(r, c, 500 + salt) > o.density) continue;
        const x = this.xOf(c);
        const z = this.zOf(r);
        let top = -Infinity;
        let bot = Infinity;
        for (let k = 0; k < list.length; k++) {
          const bl = list[k];
          const d2 = ((x - bl.x) ** 2 + (z - bl.z) ** 2) / bl.radius ** 2;
          if (d2 >= 1) continue;
          const s = Math.sqrt(1 - d2);
          if (merge) {
            top = Math.max(top, bl.y + bl.up * s);
            bot = Math.min(bot, bl.y - bl.down * s);
          } else {
            span(bl.y + bl.up * s, bl.y - bl.down * s, 600 + salt + 2 * k, 601 + salt + 2 * k, i);
          }
        }
        if (merge && top !== -Infinity) span(top, bot, 3 + salt, 4 + salt, i);
      }
    }
  }

  /**
   * A stem, grown layer by layer from (x0, z0) toward (x1, y1, z1). Each layer
   * takes the dark modules within its radius that touch the layer below, so
   * the stem never floats; where the code leaves a gap it steps sideways to
   * the nearest dark module. It stops where it disappears into the crown.
   * Returns the modules it stands on.
   */
  stem(o: StemOptions): number[] {
    const y0 = o.y0 ?? 0;
    const span = Math.max(1, o.y1 - y0 - 1);
    const curve = o.curve ?? 1;
    const wob = o.wobble ?? 0;
    const p1 = hash(o.salt, 1, 811) * Math.PI * 2;
    const p2 = hash(o.salt, 2, 811) * Math.PI * 2;
    const w0 = o.w0 ?? 1;
    const w1 = o.w1 ?? w0;
    let prev: number[] = [];
    let base: number[] = [];
    for (let y = y0; y < o.y1 && y < this.H - 1; y++) {
      const t = (y - y0) / span;
      const tc = t ** curve;
      const ramp = Math.min(1, t * 3);
      const cx = o.x0 + (o.x1 - o.x0) * tc + wob * Math.sin(t * 4.2 + p1) * ramp;
      const cz = o.z0 + (o.z1 - o.z0) * tc + wob * Math.sin(t * 3.4 + p2) * ramp;
      const r = o.r0 + (o.r1 - o.r0) * t;
      const allowed = y <= 1 ? this.rootCell : this.okCell;
      let layer = this.within(cx, cz, r, allowed);
      if (prev.length) layer = layer.filter((i) => this.touches(i, prev));
      if (!layer.length) {
        const pool = prev.length ? this.around(prev, allowed) : this.within(cx, cz, r + 2.5, allowed);
        if (!pool.length) break;
        layer = [this.nearest(pool, cx, cz)];
      }
      const w = w0 + (w1 - w0) * t;
      let swallowed = 0;
      for (const i of layer) {
        if (this.get(i, y) === LEAF) {
          swallowed++;
          continue;
        }
        const shade = o.shade ? o.shade(y, i) : Math.floor(hash(i, y, 900 + o.salt) * 3);
        this.put(i, y, WOOD, w, 1, shade);
      }
      if (y === y0) base = layer;
      if (swallowed === layer.length && !o.through) break;
      prev = layer;
    }
    return base;
  }

  /** A low root flare spreading from the stem's base over neighbouring dark modules. */
  flare(seeds: number[], x: number, z: number, radius: number, salt: number) {
    const { N } = this;
    const seen = new Set(seeds);
    const queue = [...seeds];
    while (queue.length) {
      const j = queue.pop()!;
      const r = Math.floor(j / N);
      const c = j % N;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (!this.inside(rr, cc)) continue;
          const i = rr * N + cc;
          if (seen.has(i) || !this.rootCell[i] || Math.hypot(this.xOf(cc) - x, this.zOf(rr) - z) > radius) continue;
          seen.add(i);
          queue.push(i);
        }
      }
    }
    for (const i of seen) {
      const d = Math.hypot(this.xOf(i % N) - x, this.zOf(Math.floor(i / N)) - z);
      const near = d < radius * 0.55;
      const hgt = near ? 2 : 1;
      for (let y = 0; y < hgt; y++) {
        const h = y === hgt - 1 && !near ? 0.7 : 1;
        this.put(i, y, WOOD, 1, h, Math.floor(hash(i, y, 950 + salt) * 3));
      }
    }
  }

  /**
   * Fruit hanging under the crown: below the lowest leaf voxel of a column,
   * inside that column's module.
   */
  hangFruit(o: {
    density: number;
    size: [number, number, number];
    salt: number;
    per?: number;
    near?: { x: number; z: number; r: number };
    minY?: number;
  }) {
    const { N } = this;
    const { bot } = this.columns(LEAF);
    const [sx, sy, sz] = o.size;
    for (let i = 0; i < N * N; i++) {
      const y = bot[i];
      if (y < (o.minY ?? 2)) continue;
      const r = Math.floor(i / N);
      const c = i % N;
      if (o.near && Math.hypot(this.xOf(c) - o.near.x, this.zOf(r) - o.near.z) > o.near.r) continue;
      if (hash(r, c, o.salt) > o.density) continue;
      if (this.get(i, y - 1) !== EMPTY) continue;
      const per = o.per ?? 1;
      const room = 0.5 - Math.max(sx, sz) / 2 - 0.04;
      for (let j = 0; j < per; j++) {
        const bottom = y - 0.02 - sy * (1 + 0.82 * j);
        if (bottom < 0.4) break;
        this.loose.push({
          x: this.xOf(c) + (hash(r, c, o.salt + 11 + j) - 0.5) * 2 * room,
          bottom,
          z: this.zOf(r) + (hash(r, c, o.salt + 31 + j) - 0.5) * 2 * room,
          sx,
          sy,
          sz,
          shade: Math.floor(hash(r, c, o.salt + 51 + j) * 3),
          cell: i,
        });
      }
    }
  }

  /**
   * Fruit set into the crown's surface: an exposed leaf voxel that rests on a
   * full leaf voxel becomes a fruit sitting on it.
   */
  surfaceFruit(o: { density: number; size: number; salt: number }) {
    const { N, H } = this;
    for (let i = 0; i < N * N; i++) {
      const r = Math.floor(i / N);
      const c = i % N;
      for (let y = 1; y < H - 1; y++) {
        if (this.get(i, y) !== LEAF || !this.isFull(i, y - 1) || this.get(i, y - 1) !== LEAF) continue;
        const open =
          this.get(i, y + 1) === EMPTY ||
          (c > 0 && this.get(i - 1, y) === EMPTY) ||
          (c < N - 1 && this.get(i + 1, y) === EMPTY) ||
          (r > 0 && this.get(i - N, y) === EMPTY) ||
          (r < N - 1 && this.get(i + N, y) === EMPTY);
        if (!open || hash(i, y, o.salt) > o.density) continue;
        const k = i * H + y;
        this.mat[k] = FRUIT;
        this.width[k] = this.height[k] = Math.round(o.size * 100);
        this.shade[k] = Math.floor(hash(i, y, o.salt + 1) * 3);
      }
    }
  }

  /**
   * The original sakura trunk: a stepped core on the crown modules nearest the
   * centre, a root flare, and five branches climbing outward one module per
   * layer until they reach the crown.
   */
  sakuraTrunk() {
    const { N } = this;
    const { top: colTop, bot: colBot } = this.columns(LEAF);
    const idx = (r: number, c: number) => r * N + c;
    const crownCells: Array<{ i: number; r: number; c: number; d: number }> = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = idx(r, c);
        if (colTop[i] >= 0) crownCells.push({ i, r, c, d: Math.hypot(this.xOf(c), this.zOf(r)) });
      }
    }
    if (!crownCells.length) return;
    crownCells.sort((a, b) => a.d - b.d);
    const seed = crownCells[0];
    let reach = Math.max(1.7, 0.06 * N);
    let core: number[] = [];
    for (let attempt = 0; attempt < 4 && core.length < 4; attempt++, reach += 0.6) {
      core = this.grow(
        seed.r,
        seed.c,
        (r, c) => colTop[idx(r, c)] >= 0 && Math.hypot(this.xOf(c) - this.xOf(seed.c), this.zOf(r) - this.zOf(seed.r)) <= reach,
      );
    }
    const trunk = new Set(core);
    const cr = core.reduce((s, i) => s + Math.floor(i / N), 0) / core.length;
    const cc = core.reduce((s, i) => s + (i % N), 0) / core.length;
    const rootCells = this.grow(
      seed.r,
      seed.c,
      (r, c) => this.rootCell[idx(r, c)] === 1 && Math.hypot(c - cc, r - cr) <= Math.max(3.2, 0.1 * N),
    );
    const roots = rootCells.filter((i) => !trunk.has(i));

    const dist = (i: number) => Math.hypot((i % N) - cc, Math.floor(i / N) - cr);
    const sorted = [...trunk].sort((a, b) => dist(a) - dist(b));
    const inner = new Set(sorted.slice(0, Math.max(2, Math.ceil(sorted.length * 0.5))));
    for (const i of trunk) {
      const r = Math.floor(i / N);
      const c = i % N;
      const reachTop = inner.has(i) ? colBot[i] : Math.max(2, Math.round(colBot[i] * (0.45 + 0.15 * hash(r, c, 8))));
      for (let y = 0; y < reachTop; y++) {
        this.put(i, y, WOOD, colTop[i] >= 0 ? 0.92 : 1, 1, Math.floor(hash(r * 7 + y, c, 9) * 3));
      }
    }
    for (const i of roots) {
      const r = Math.floor(i / N);
      const c = i % N;
      const near = dist(i) < 2.3;
      const hgt = near ? 2 : 1;
      for (let y = 0; y < hgt; y++) {
        const w = colTop[i] >= 0 ? 0.92 : 1;
        this.put(i, y, WOOD, w, y === hgt - 1 && !near ? 0.7 : 1, Math.floor(hash(r, c * 3 + y, 10) * 3));
      }
    }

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
            if (!this.dark(r + dr, c + dc)) continue;
            const dot = (dc * dir[0] + dr * dir[1]) / Math.hypot(dr, dc);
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
        this.put(next, y, WOOD, 0.72, 1, Math.floor(hash(r, c, 13 + j) * 3));
      }
    }
  }

  /** 8-connected flood fill from (r0, c0) over modules that pass `ok`. */
  grow(r0: number, c0: number, ok: (r: number, c: number) => boolean): number[] {
    const { N } = this;
    const seen = new Set<number>([r0 * N + c0]);
    const queue = [[r0, c0]];
    while (queue.length) {
      const [r, c] = queue.pop()!;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (!this.inside(rr, cc) || seen.has(rr * N + cc) || !ok(rr, cc)) continue;
          seen.add(rr * N + cc);
          queue.push([rr, cc]);
        }
      }
    }
    return [...seen];
  }
}
