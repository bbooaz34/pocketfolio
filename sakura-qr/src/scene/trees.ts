import { hash, LEAF, type Blob, type Grower } from './grow.ts';

/**
 * Tree shapes. Each one is grown into the same kind of voxel grid with the
 * same rule: crown, wood and fruit only over dark modules. Sizes scale with
 * N, the QR symbol's width in modules, so a longer link grows a bigger tree.
 */
export interface TreeSpec {
  id: string;
  grow: (g: Grower) => void;
}

const TAU = Math.PI * 2;

/** A ring of blobs around the centre: the lumpy outline of a broad crown. */
function ring(
  N: number,
  count: number,
  salt: number,
  o: { phase: number; dist: [number, number]; radius: [number, number]; y: [number, number]; up: [number, number]; down: [number, number] },
): Blob[] {
  const out: Blob[] = [];
  const lerp = ([a, b]: [number, number], t: number) => N * (a + (b - a) * t);
  for (let i = 0; i < count; i++) {
    const h1 = hash(i, 1, salt);
    const h2 = hash(i, 2, salt);
    const a = (i / count) * TAU + o.phase + (h1 - 0.5) * 0.45;
    const d = lerp(o.dist, h2);
    out.push({
      x: Math.cos(a) * d,
      z: Math.sin(a) * d,
      radius: lerp(o.radius, h1),
      y: lerp(o.y, h2),
      up: lerp(o.up, h1),
      down: lerp(o.down, h2),
    });
  }
  return out;
}

/**
 * Stems from one base toward points around it: a trunk that splits into limbs,
 * with a root flare. The base moves to the nearest dense patch of dark modules
 * (for example when an alignment pattern sits at the centre of a large code).
 */
function limbs(
  g: Grower,
  count: number,
  salt: number,
  o: {
    base?: [number, number];
    spread?: number;
    dist: number;
    y: number;
    r0: number;
    r1: number;
    w0?: number;
    w1?: number;
    curve: number;
    wobble: number;
    phase?: number;
    flare: number;
  },
) {
  const [wx, wz] = o.base ?? [0, 0];
  const { x: bx, z: bz } = g.bestCentre(wx, wz, 1.5, Math.max(3, 0.12 * g.N));
  const bases: number[] = [];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * TAU + (o.phase ?? 0.5) + (hash(k, 3, salt) - 0.5) * 0.7;
    const d = o.dist * (0.75 + 0.5 * hash(k, 4, salt));
    const sp = o.spread ?? 0;
    bases.push(
      ...g.stem({
        x0: bx + Math.cos(a) * sp,
        z0: bz + Math.sin(a) * sp,
        x1: bx + Math.cos(a) * d,
        z1: bz + Math.sin(a) * d,
        y1: Math.round(o.y * (0.85 + 0.3 * hash(k, 5, salt))),
        r0: o.r0,
        r1: o.r1,
        w0: o.w0,
        w1: o.w1,
        curve: o.curve,
        wobble: o.wobble,
        salt: salt + k,
      }),
    );
  }
  if (o.flare > 0) g.flare(bases, bx, bz, o.flare, salt);
  return { x: bx, z: bz };
}

export const SAKURA: TreeSpec = {
  id: 'sakura',
  grow(g) {
    const N = g.N;
    // A broad sakura crown: one dome, a ring of drooping clumps and a few clumps on top.
    const blobs: Blob[] = [{ x: 0, z: 0, radius: 0.31 * N, y: 0.6 * N, up: 0.27 * N, down: 0.16 * N }];
    const RING = 8;
    for (let i = 0; i < RING; i++) {
      const h1 = hash(i, 1, 91);
      const h2 = hash(i, 2, 91);
      const a = (i / RING) * TAU + 0.35 + (h1 - 0.5) * 0.45;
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
      const a = (i / 3) * TAU + 1.1 + h1;
      blobs.push({
        x: Math.cos(a) * N * 0.13,
        z: Math.sin(a) * N * 0.13,
        radius: N * (0.15 + 0.03 * h1),
        y: N * 0.76,
        up: N * (0.12 + 0.04 * h1),
        down: N * 0.05,
      });
    }
    g.blobs(blobs, { merge: true });
    g.sakuraTrunk();
  },
};

// ── Trees of the Land of Israel ──

/** Olive: a low, wide, layered silver-green crown on a gnarled, twisting multi-stem trunk. */
export const OLIVE: TreeSpec = {
  id: 'olive',
  grow(g) {
    const N = g.N;
    const clumps: Blob[] = [
      { x: 0.02 * N, z: 0.01 * N, radius: 0.19 * N, y: 0.5 * N, up: 0.12 * N, down: 0.07 * N },
      ...ring(N, 7, 1201, {
        phase: 0.4,
        dist: [0.17, 0.26],
        radius: [0.11, 0.16],
        y: [0.31, 0.47],
        up: [0.07, 0.12],
        down: [0.04, 0.07],
      }),
      ...ring(N, 3, 1202, { phase: 1.6, dist: [0.08, 0.13], radius: [0.1, 0.13], y: [0.55, 0.6], up: [0.06, 0.09], down: [0.03, 0.04] }),
    ];
    g.blobs(clumps, { merge: false, minBottom: 5, salt: 100 });
    // three gnarled stems that part low and twist apart
    limbs(g, 3, 1210, {
      base: [0.02 * N, 0.03 * N],
      spread: 1.3,
      dist: 0.2 * N,
      y: 0.46 * N,
      r0: 1.55,
      r1: 0.6,
      curve: 0.85,
      wobble: 1.3,
      phase: 0.9,
      flare: Math.max(2.8, 0.085 * N),
    });
    g.hangFruit({ density: 0.12, size: [0.3, 0.36, 0.3], salt: 1230 });
  },
};

/** Palestine oak: a dense, dark, lumpy dome on a short trunk that splits into heavy limbs. */
export const OAK: TreeSpec = {
  id: 'oak',
  grow(g) {
    const N = g.N;
    const blobs: Blob[] = [
      { x: 0, z: 0, radius: 0.3 * N, y: 0.5 * N, up: 0.23 * N, down: 0.13 * N },
      ...ring(N, 7, 1301, { phase: 0.2, dist: [0.19, 0.23], radius: [0.14, 0.18], y: [0.45, 0.53], up: [0.12, 0.17], down: [0.08, 0.11] }),
      ...ring(N, 3, 1302, { phase: 1.3, dist: [0.1, 0.13], radius: [0.13, 0.16], y: [0.66, 0.7], up: [0.09, 0.12], down: [0.04, 0.05] }),
    ];
    g.blobs(blobs, { merge: true, minBottom: 3, salt: 200 });
    limbs(g, 4, 1310, { dist: 0.15 * N, y: 0.42 * N, r0: 1.5, r1: 0.7, curve: 1.8, wobble: 0.4, flare: Math.max(2.8, 0.09 * N) });
    g.hangFruit({ density: 0.06, size: [0.34, 0.38, 0.34], salt: 1330 });
  },
};

/** Almond in bloom: a vase of bare dark branches tipped with airy clusters of blossom. */
export const ALMOND: TreeSpec = {
  id: 'almond',
  grow(g) {
    const N = g.N;
    const B = 6;
    const curve = 1.05;
    const at = g.bestCentre(0, 0, 1.5, Math.max(3, 0.12 * N));
    const tips: Array<{ x: number; z: number; y: number }> = [];
    for (let k = 0; k < B; k++) {
      const a = (k / B) * TAU + 0.3 + (hash(k, 1, 1401) - 0.5) * 0.6;
      const d = N * (0.2 + 0.07 * hash(k, 2, 1401));
      tips.push({ x: at.x + Math.cos(a) * d, z: at.z + Math.sin(a) * d, y: N * (0.6 + 0.12 * hash(k, 3, 1401)) });
    }
    // a light cloud of blossom, hollow enough to show the branches inside
    const cloud: Blob[] = [{ x: at.x, z: at.z, y: 0.63 * N, radius: 0.25 * N, up: 0.13 * N, down: 0.08 * N }];
    tips.forEach((tip, k) => {
      cloud.push({ x: tip.x, z: tip.z, y: tip.y, radius: N * (0.11 + 0.03 * hash(k, 4, 1402)), up: 0.07 * N, down: 0.06 * N });
    });
    g.blobs(cloud, { merge: true, density: 0.84, holes: 0.42, minBottom: 6, salt: 300 });
    const bases: number[] = [];
    tips.forEach((tip, k) => {
      bases.push(
        ...g.stem({
          x0: at.x,
          z0: at.z,
          x1: tip.x,
          z1: tip.z,
          y1: Math.round(tip.y),
          r0: 1.15,
          r1: 0.45,
          w0: 1,
          w1: 0.6,
          curve,
          wobble: 0.5,
          salt: 1410 + k,
          through: true,
        }),
      );
    });
    g.flare(bases, at.x, at.z, Math.max(2.2, 0.07 * N), 3);
  },
};

/** Carob: an evergreen, very dense dark dome that reaches low, with long hanging pods. */
export const CAROB: TreeSpec = {
  id: 'carob',
  grow(g) {
    const N = g.N;
    const blobs: Blob[] = [
      { x: 0, z: 0, radius: 0.33 * N, y: 0.42 * N, up: 0.22 * N, down: 0.21 * N },
      ...ring(N, 8, 1501, { phase: 0.1, dist: [0.22, 0.25], radius: [0.15, 0.18], y: [0.34, 0.4], up: [0.12, 0.15], down: [0.13, 0.16] }),
      ...ring(N, 2, 1502, { phase: 0.8, dist: [0.08, 0.11], radius: [0.14, 0.16], y: [0.57, 0.6], up: [0.08, 0.1], down: [0.05, 0.05] }),
    ];
    g.blobs(blobs, { merge: true, minBottom: 3, salt: 400 });
    limbs(g, 3, 1510, { dist: 0.12 * N, y: 0.3 * N, r0: 1.8, r1: 1.0, curve: 1.5, wobble: 0.3, flare: Math.max(3, 0.09 * N) });
    g.hangFruit({ density: 0.1, size: [0.18, 0.85, 0.22], salt: 1530, minY: 3 });
  },
};

/** Date palm: a tall, ringed, gently leaning trunk with drooping fronds and hanging date clusters. */
export const DATE_PALM: TreeSpec = {
  id: 'palm',
  grow(g) {
    const N = g.N;
    const yc = Math.round(0.7 * N);
    const head = g.bestCentre(0.03 * N, -0.03 * N, Math.max(1.6, 0.06 * N), 0.08 * N);
    const ringShade = (y: number) => (y % 3 === 0 ? 0 : y % 3 === 1 ? 1 : 2);
    const foot = g.bestCentre(-0.07 * N, 0.06 * N, 1.2, Math.max(3, 0.08 * N));
    const base = g.stem({
      x0: foot.x,
      z0: foot.z,
      x1: head.x,
      z1: head.z,
      y1: yc,
      r0: 1.35,
      r1: 1.0,
      curve: 2,
      wobble: 0.2,
      salt: 1610,
      shade: ringShade,
    });
    g.flare(base, foot.x, foot.z, 1.9, 5);
    g.blobs([{ x: head.x, z: head.z, radius: Math.max(1.7, 0.06 * N), y: yc + 0.5, up: 1.6, down: 1.4 }], { merge: true, minBottom: 2, salt: 1620 });
    fronds(g, head.x, head.z, yc + 1, 15, 0.4 * N, 1630);
    g.hangFruit({ density: 0.55, size: [0.34, 0.3, 0.34], salt: 1640, per: 3, near: { x: head.x, z: head.z, r: Math.max(2.2, 0.08 * N) } });
  },
};

/**
 * Fronds radiate from the crown, rise a little and droop. Each walks outward
 * over dark modules only, so it bends wherever the code leaves a gap; leaflets
 * hang from its sides.
 */
function fronds(g: Grower, cx: number, cz: number, yc: number, count: number, L: number, salt: number) {
  const N = g.N;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * TAU + hash(k, 1, salt) * 0.5;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const len = L * (0.8 + 0.35 * hash(k, 2, salt));
    const A = 0.45 + 0.2 * hash(k, 3, salt);
    const B = (A + 0.38) / len;
    let r = Math.min(N - 1, Math.max(0, Math.floor(cz + N / 2)));
    let c = Math.min(N - 1, Math.max(0, Math.floor(cx + N / 2)));
    let prevY = yc;
    for (let step = 0; step < Math.ceil(len * 1.8); step++) {
      const curAlong = (g.xOf(c) - cx) * dx + (g.zOf(r) - cz) * dz;
      let next = -1;
      let bestScore = -Infinity;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if ((!dr && !dc) || !g.inside(rr, cc) || !g.okCell[rr * N + cc]) continue;
          const px = g.xOf(cc) - cx;
          const pz = g.zOf(rr) - cz;
          const along = px * dx + pz * dz;
          if (along < curAlong + 0.3) continue;
          const off = Math.abs(-px * dz + pz * dx);
          const score = along - curAlong - 0.7 * off;
          if (score > bestScore) {
            bestScore = score;
            next = rr * N + cc;
          }
        }
      }
      if (next < 0) break;
      r = Math.floor(next / N);
      c = next % N;
      const d = Math.hypot(g.xOf(c) - cx, g.zOf(r) - cz);
      if (d > len) break;
      const y = Math.round(yc + A * d - B * d * d);
      if (y < 3) break;
      // the rib, kept joined to the previous step
      for (let yy = y; yy <= Math.max(y, prevY - 1); yy++) g.put(next, yy, LEAF);
      // leaflets on both sides, a step lower toward the tip
      const drop = d > len * 0.45 ? 1 : 0;
      for (const side of [-1, 1]) {
        const sr = r + Math.round(dx * side);
        const sc = c + Math.round(-dz * side);
        if (g.inside(sr, sc) && g.okCell[sr * N + sc]) {
          g.put(sr * N + sc, y - drop, LEAF);
          if (drop && d > len * 0.75) g.put(sr * N + sc, y - 2, LEAF);
        }
      }
      prevY = y;
    }
  }
}

/** Mediterranean cypress: three tall, narrow flames standing in a row. */
export const CYPRESS: TreeSpec = {
  id: 'cypress',
  grow(g) {
    const N = g.N;
    const R = Math.max(2.6, 0.095 * N);
    const row = [
      { x: 0, z: 0, h: 0.93 * N, r: R },
      { x: 0.18 * N, z: -0.15 * N, h: 0.7 * N, r: R * 0.92 },
      { x: -0.17 * N, z: 0.19 * N, h: 0.6 * N, r: R * 0.88 },
    ];
    row.forEach((t, k) => {
      const at = g.bestCentre(t.x, t.z, t.r, 0.06 * N);
      spire(g, at.x, at.z, t.h, t.r, 1700 + k * 10);
      const base = g.stem({ x0: at.x, z0: at.z, x1: at.x, z1: at.z, y1: 3, r0: 0.75, r1: 0.6, salt: 1705 + k * 10 });
      g.flare(base, at.x, at.z, 1.6, 6 + k);
    });
  },
};

function spire(g: Grower, cx: number, cz: number, height: number, radius: number, salt: number) {
  const N = g.N;
  const BOTTOM = 2;
  for (const i of g.within(cx, cz, radius, g.okCell)) {
    const r = Math.floor(i / N);
    const c = i % N;
    const q = Math.hypot(g.xOf(c) - cx, g.zOf(r) - cz) / radius;
    // widest a fifth of the way up, drawn to a point at the top
    const uTop = 0.2 + 0.8 * (1 - q ** (1 / 0.8));
    const uBot = q > 0.8 ? (q - 0.8) * 1.2 : 0;
    const top = Math.round(BOTTOM + uTop * height + (hash(r, c, salt) - 0.5) * 1.4);
    const bot = Math.max(BOTTOM, Math.round(BOTTOM + uBot * height + (hash(r, c, salt + 1) - 0.5) * 1.2));
    g.fillLeaf(i, bot, Math.max(bot + 1, top));
  }
}

/** Pomegranate: a rounded shrub on several thin stems, red fruit set into its surface. */
export const POMEGRANATE: TreeSpec = {
  id: 'pomegranate',
  grow(g) {
    const N = g.N;
    const blobs: Blob[] = [
      { x: 0, z: 0, radius: 0.27 * N, y: 0.43 * N, up: 0.19 * N, down: 0.16 * N },
      ...ring(N, 6, 1801, { phase: 0.5, dist: [0.15, 0.19], radius: [0.12, 0.15], y: [0.38, 0.45], up: [0.1, 0.13], down: [0.09, 0.11] }),
    ];
    g.blobs(blobs, { merge: true, minBottom: 4, salt: 500 });
    limbs(g, 5, 1810, { spread: 1.8, dist: 0.13 * N, y: 0.34 * N, r0: 0.6, r1: 0.5, w0: 0.66, w1: 0.56, curve: 1.2, wobble: 0.5, flare: 2.2 });
    g.surfaceFruit({ density: 0.075, size: 0.74, salt: 1830 });
    g.hangFruit({ density: 0.04, size: [0.5, 0.5, 0.5], salt: 1840 });
  },
};

/** Fig: a broad, low-branching crown of big light leaves on smooth grey limbs. */
export const FIG: TreeSpec = {
  id: 'fig',
  grow(g) {
    const N = g.N;
    const blobs: Blob[] = [
      { x: 0, z: 0, radius: 0.32 * N, y: 0.5 * N, up: 0.17 * N, down: 0.11 * N },
      ...ring(N, 8, 1901, { phase: 0.7, dist: [0.22, 0.26], radius: [0.13, 0.16], y: [0.43, 0.5], up: [0.09, 0.12], down: [0.06, 0.08] }),
    ];
    g.blobs(blobs, { merge: true, minBottom: 4, salt: 600 });
    limbs(g, 3, 1910, { spread: 0.6, dist: 0.18 * N, y: 0.42 * N, r0: 1.35, r1: 0.75, curve: 1.25, wobble: 0.5, phase: 0.2, flare: Math.max(2.4, 0.075 * N) });
    g.hangFruit({ density: 0.07, size: [0.4, 0.42, 0.4], salt: 1930 });
  },
};

export const ISRAELI_TREES: TreeSpec[] = [OLIVE, OAK, ALMOND, CAROB, DATE_PALM, CYPRESS, POMEGRANATE, FIG];
