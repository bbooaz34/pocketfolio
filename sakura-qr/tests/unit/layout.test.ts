import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { encodeQR, KIND } from '../../src/qr.ts';
import { buildLayout, DARK_PARTS, STRIDE, PART_NAMES, QUIET, ISRAEL_GARDEN, type Layout } from '../../src/scene/layout.ts';
import { ISRAELI_TREES } from '../../src/scene/trees.ts';
import { parseUrlInput } from '../../src/url.ts';

const URLS = [
  'https://www.instagram.com/abdou.designn/',
  'https://example.com/sakura?bloom=spring&id=42',
  'https://a.co',
  'https://github.com/mrdoob/three.js/blob/dev/src/objects/InstancedMesh.js#L1-L40',
];

/** xz bounds of an instance, including its rotation about y. */
function bounds(d: Float32Array, k: number) {
  const o = k * STRIDE;
  const [x, , z, sx, , sz, rot] = [d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6]];
  const cs = Math.abs(Math.cos(rot));
  const sn = Math.abs(Math.sin(rot));
  const hx = (cs * sx + sn * sz) / 2;
  const hz = (sn * sx + cs * sz) / 2;
  return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, top: d[o + 1] + d[o + 4] / 2 };
}

/**
 * CPU stand-in for the overhead camera: for each module, which part's top face
 * is highest over the module centre? Dark parts → dark module.
 */
function projectTop(layout: Layout): Uint8Array {
  const N = layout.size;
  const best = new Float32Array(N * N).fill(-Infinity);
  const dark = new Uint8Array(N * N);
  for (const part of PART_NAMES) {
    const buf = layout.parts[part];
    for (let k = 0; k < buf.count; k++) {
      const bb = bounds(buf.data, k);
      // every module whose centre lies under this box
      for (let r = Math.ceil(bb.z0 + N / 2 - 0.5); r <= Math.floor(bb.z1 + N / 2 - 0.5); r++) {
        for (let c = Math.ceil(bb.x0 + N / 2 - 0.5); c <= Math.floor(bb.x1 + N / 2 - 0.5); c++) {
          if (r < 0 || c < 0 || r >= N || c >= N) continue;
          const i = r * N + c;
          if (bb.top > best[i]) {
            best[i] = bb.top;
            dark[i] = DARK_PARTS.includes(part) ? 1 : 0;
          }
        }
      }
    }
  }
  return dark;
}

function toImage(dark: Uint8Array, N: number, scale = 8) {
  const W = (N + 2 * QUIET) * scale;
  const px = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!dark[r * N + c]) continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const o = (((r + QUIET) * scale + y) * W + (c + QUIET) * scale + x) * 4;
          px[o] = px[o + 1] = px[o + 2] = 0;
        }
      }
    }
  }
  return { px, W };
}

for (const url of URLS) {
  test(`every dark voxel stands inside one dark module — ${url}`, () => {
    const m = encodeQR(url);
    const layout = buildLayout(m);
    const N = m.size;
    let checked = 0;
    for (const part of DARK_PARTS) {
      const buf = layout.parts[part];
      for (let k = 0; k < buf.count; k++) {
        const cell = buf.cell[k];
        assert.ok(cell >= 0, `${part} #${k} has no module`);
        assert.equal(m.dark[cell], 1, `${part} #${k} stands on a light module`);
        const r = Math.floor(cell / N);
        const c = cell % N;
        const bb = bounds(buf.data, k);
        const x0 = c - N / 2;
        const z0 = r - N / 2;
        const eps = 1e-4;
        assert.ok(bb.x0 >= x0 - eps && bb.x1 <= x0 + 1 + eps, `${part} #${k} spills out of its module in x`);
        assert.ok(bb.z0 >= z0 - eps && bb.z1 <= z0 + 1 + eps, `${part} #${k} spills out of its module in z`);
        checked++;
      }
    }
    assert.ok(checked > 500, `only ${checked} dark voxels`);
    assert.ok(layout.parts.leaf.count > 300, 'crown is too thin');
    assert.ok(layout.parts.trunk.count > 10, 'trunk is missing');
  });

  test(`the top projection of the scene is exactly the QR matrix and decodes — ${url}`, () => {
    const m = encodeQR(url);
    const layout = buildLayout(m);
    const top = projectTop(layout);
    let mismatches = 0;
    for (let i = 0; i < top.length; i++) if (top[i] !== m.dark[i]) mismatches++;
    assert.equal(mismatches, 0);
    const { px, W } = toImage(top, m.size);
    const decoded = jsQR(px, W, W);
    assert.equal(decoded?.data, url);
  });
}

/**
 * Finer raster of the top view: 6×6 sample points inside every module (away
 * from its border). Every point of a dark module must be covered by a dark top
 * surface, and every point of a light module by ground — so there are no pale
 * seams inside dark areas and no dark specks inside light ones.
 */
function rasterTop(layout: Layout, samples = 6) {
  const N = layout.size;
  const R = N * samples;
  const best = new Float32Array(R * R).fill(-Infinity);
  const dark = new Uint8Array(R * R);
  const coord = (k: number) => Math.floor(k / samples) - N / 2 + (0.08 + 0.84 * ((k % samples) + 0.5) / samples);
  for (const part of PART_NAMES) {
    const isDark = DARK_PARTS.includes(part);
    const buf = layout.parts[part];
    for (let k = 0; k < buf.count; k++) {
      const bb = bounds(buf.data, k);
      const o = k * STRIDE;
      const rot = buf.data[o + 6];
      for (let zi = 0; zi < R; zi++) {
        const z = coord(zi);
        if (z < bb.z0 || z > bb.z1) continue;
        for (let xi = 0; xi < R; xi++) {
          const x = coord(xi);
          if (x < bb.x0 || x > bb.x1) continue;
          if (rot !== 0) {
            // exact test for rotated boxes
            const dx = x - buf.data[o];
            const dz = z - buf.data[o + 2];
            const lx = dx * Math.cos(rot) - dz * Math.sin(rot);
            const lz = dx * Math.sin(rot) + dz * Math.cos(rot);
            if (Math.abs(lx) > buf.data[o + 3] / 2 || Math.abs(lz) > buf.data[o + 5] / 2) continue;
          }
          const i = zi * R + xi;
          if (bb.top > best[i]) {
            best[i] = bb.top;
            dark[i] = isDark ? 1 : 0;
          }
        }
      }
    }
  }
  return { dark, R, samples };
}

for (const url of URLS.slice(0, 2)) {
  test(`dark modules are fully covered and light modules stay clear from above — ${url}`, () => {
    const m = encodeQR(url);
    const layout = buildLayout(m);
    const { dark, R, samples } = rasterTop(layout);
    let bad = 0;
    for (let zi = 0; zi < R; zi++) {
      for (let xi = 0; xi < R; xi++) {
        const cell = Math.floor(zi / samples) * m.size + Math.floor(xi / samples);
        if (dark[zi * R + xi] !== m.dark[cell]) bad++;
      }
    }
    assert.equal(bad, 0, `${bad} top-view samples disagree with the matrix`);
  });
}

// ── Trees of the Israeli version: the same guarantees for every species ──

const IL_URLS = [
  'https://www.instagram.com/abdou.designn/',
  'https://he.wikipedia.org/wiki/זית_אירופי',
  'https://a.co',
  'https://www.kkl.org.il/forests-in-israel/' + 'trees-and-plants/'.repeat(5) + '?tree=olive&lang=he',
];

for (const tree of ISRAELI_TREES) {
  for (const url of IL_URLS) {
    test(`${tree.id}: dark voxels only on dark modules, top view decodes — ${url}`, () => {
      const m = encodeQR(url);
      const layout = buildLayout(m, tree, ISRAEL_GARDEN);
      const N = m.size;
      for (const part of DARK_PARTS) {
        const buf = layout.parts[part];
        for (let k = 0; k < buf.count; k++) {
          const cell = buf.cell[k];
          assert.ok(cell >= 0 && m.dark[cell] === 1, `${part} #${k} stands on a light module`);
          const bb = bounds(buf.data, k);
          const x0 = (cell % N) - N / 2;
          const z0 = Math.floor(cell / N) - N / 2;
          const eps = 1e-4;
          assert.ok(bb.x0 >= x0 - eps && bb.x1 <= x0 + 1 + eps, `${part} #${k} spills out of its module in x`);
          assert.ok(bb.z0 >= z0 - eps && bb.z1 <= z0 + 1 + eps, `${part} #${k} spills out of its module in z`);
        }
      }
      const minLeaf = tree.id === 'palm' ? 80 : 150; // a palm's crown is a few fronds
      assert.ok(layout.parts.leaf.count > minLeaf, `crown is too thin (${layout.parts.leaf.count})`);
      assert.ok(layout.parts.trunk.count > 5, `trunk is missing (${layout.parts.trunk.count})`);
      const top = projectTop(layout);
      let mismatches = 0;
      for (let i = 0; i < top.length; i++) if (top[i] !== m.dark[i]) mismatches++;
      assert.equal(mismatches, 0);
      const { px, W } = toImage(top, N);
      assert.equal(jsQR(px, W, W)?.data, url);
    });
  }
  for (const url of IL_URLS.slice(0, 2)) {
    test(`${tree.id}: dark modules fully covered, light modules clear — ${url}`, () => {
      const m = encodeQR(url);
      const { dark, R, samples } = rasterTop(buildLayout(m, tree, ISRAEL_GARDEN));
      let bad = 0;
      for (let zi = 0; zi < R; zi++) {
        for (let xi = 0; xi < R; xi++) {
          const cell = Math.floor(zi / samples) * m.size + Math.floor(xi / samples);
          if (dark[zi * R + xi] !== m.dark[cell]) bad++;
        }
      }
      assert.equal(bad, 0, `${bad} top-view samples disagree with the matrix`);
    });
  }
}

test('species grow different shapes from the same code', () => {
  const m = encodeQR(IL_URLS[0]);
  const shape = (t: (typeof ISRAELI_TREES)[number]) => {
    const l = buildLayout(m, t, ISRAEL_GARDEN);
    return { top: l.canopy.top, radius: l.canopy.radius, fruit: l.parts.fruit.count, leaf: l.parts.leaf.count };
  };
  const s = Object.fromEntries(ISRAELI_TREES.map((t) => [t.id, shape(t)]));
  assert.ok(s.cypress.top > s.olive.top * 1.25, 'cypress should be far taller than olive');
  assert.ok(s.olive.radius > s.cypress.radius, 'olive should be wider than a cypress row');
  assert.ok(s.palm.top > s.carob.top, 'the palm should stand above the carob');
  for (const id of ['olive', 'oak', 'carob', 'palm', 'pomegranate', 'fig']) assert.ok(s[id].fruit > 0, `${id} has no fruit`);
  assert.equal(s.almond.fruit, 0);
  assert.equal(new Set(Object.values(s).map((v) => v.leaf)).size, ISRAELI_TREES.length);
});

test('a Hebrew link is encoded as UTF-8 and decodes to the same text', () => {
  const url = IL_URLS[1];
  const m = encodeQR(url);
  const { px, W } = toImage(m.dark, m.size);
  assert.equal(jsQR(px, W, W)?.data, url);
});

test('function patterns are classified and kept', () => {
  const m = encodeQR(URLS[0]);
  const N = m.size;
  let finder = 0;
  let align = 0;
  for (let i = 0; i < N * N; i++) {
    if (m.kind[i] === KIND.FINDER) finder++;
    if (m.kind[i] === KIND.ALIGNMENT) align++;
  }
  assert.equal(finder, 3 * 49);
  assert.ok(m.version >= 3);
  assert.equal(align, 25 * (m.version >= 7 ? 6 : 1));
  // finder top-left corner, timing row
  assert.equal(m.dark[0], 1);
  for (let c = 8; c < N - 8; c++) assert.equal(m.dark[6 * N + c], c % 2 === 0 ? 1 : 0);
});

test('the layout is the same for the same matrix (season changes never move voxels)', () => {
  const a = buildLayout(encodeQR(URLS[1]));
  const b = buildLayout(encodeQR(URLS[1]));
  for (const p of PART_NAMES) assert.deepEqual(a.parts[p].data, b.parts[p].data);
});

test('URL validation', () => {
  assert.deepEqual(parseUrlInput('  https://example.com/a  '), { ok: true, value: 'https://example.com/a' });
  assert.deepEqual(parseUrlInput('example.com/x?y=1'), { ok: true, value: 'https://example.com/x?y=1' });
  assert.deepEqual(parseUrlInput('http://localhost:5173'), { ok: true, value: 'http://localhost:5173' });
  for (const bad of ['', 'not a url', 'ftp://example.com', 'mailto:a@b.co', 'javascript:alert(1)', 'https://', 'hello', 'https://exa mple.com']) {
    assert.equal(parseUrlInput(bad).ok, false, bad);
  }
  assert.equal(parseUrlInput('https://example.com/' + 'a'.repeat(500)).ok, false);
});
