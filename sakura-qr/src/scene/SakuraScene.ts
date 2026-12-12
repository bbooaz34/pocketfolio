import * as THREE from 'three';
import type { QRMatrix } from '../qr.ts';
import { topFactor, type ScenePalette } from '../palettes.ts';
import { buildLayout, PART_NAMES, SAKURA_GARDEN, STRIDE, type GardenStyle, type Layout, type PartName } from './layout.ts';
import { SAKURA, type TreeSpec } from './trees.ts';

export type View = 'tree' | 'qr';

/** World size of the stone base's outer edge. Every layout is scaled to it. */
const WORLD = 10;
const ANGLED = { theta: THREE.MathUtils.degToRad(45), phi: THREE.MathUtils.degToRad(31) };
const OVERHEAD = { theta: 0, phi: Math.PI / 2 };
const DURATION = 1.5; // seconds for a full reveal

const STATIC_COLORS: Partial<Record<PartName, string[]>> = {
  tile: ['#f7f4ee', '#f3efe7', '#faf8f3'],
  mortar: ['#e3dccf'],
  rim: ['#cbc3b6', '#c0b8ab', '#d4cdc1', '#b9b1a4'],
  plinth: ['#a9a194'],
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface SceneDebug {
  id: string;
  progress: number;
  eased: number;
  view: View;
  settled: boolean;
  builds: number;
  paletteKey: string | null;
  shadowIntensity: number;
  particlesVisible: boolean;
  cameraPhiDeg: number;
  cameraThetaDeg: number;
  frames: number;
  qrText: string | null;
  qrVersion: number | null;
  treeId: string | null;
}

/**
 * Lambert material for voxels.
 *  - uTopK darkens upward faces only: a pastel crown keeps pastel sides while
 *    the faces the scanner sees stay dark enough.
 *  - uEdge shades each cube's rim, so cubes that touch (no pale seams from
 *    above) still read as separate tiny cubes.
 */
function voxelMaterial(edge = 0) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uTopK = { value: 1 };
  const uEdge = { value: edge };
  mat.userData.uTopK = uTopK;
  mat.userData.uEdge = uEdge;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTopK = uTopK;
    shader.uniforms.uEdge = uEdge;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTop;\nvarying vec3 vLocal;\nvarying vec3 vObjN;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTop = step(0.5, normal.y);\nvLocal = position;\nvObjN = abs(normal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vTop;\nvarying vec3 vLocal;\nvarying vec3 vObjN;\nuniform float uTopK;\nuniform float uEdge;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 ee = 0.5 - abs(vLocal);
        float dEdge = min(min(mix(ee.x, 1.0, vObjN.x), mix(ee.y, 1.0, vObjN.y)), mix(ee.z, 1.0, vObjN.z));
        float rim = 1.0 - smoothstep(0.0, 0.085, dEdge);
        diffuseColor.rgb *= (1.0 - uEdge * rim) * mix(1.0, uTopK, vTop);`,
      );
  };
  return mat;
}

const EDGE: Partial<Record<PartName, number>> = {
  leaf: 0.22,
  hedge: 0.16,
  grass: 0.12,
  trunk: 0.2,
  fruit: 0.14,
  rim: 0.12,
  plinth: 0.1,
};

interface Particle {
  x: number;
  y: number;
  z: number;
  vy: number;
  phase: number;
  spin: number;
  drift: number;
}

export class SakuraScene {
  readonly id = Math.random().toString(36).slice(2, 10);
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  private root = new THREE.Group();
  private box = new THREE.BoxGeometry(1, 1, 1);
  private materials = {} as Record<PartName, THREE.MeshLambertMaterial>;
  private meshes = new Map<PartName, THREE.InstancedMesh>();
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private floorShadow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private blob: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private petals: THREE.InstancedMesh;
  private petalMat: THREE.MeshLambertMaterial;
  private particles: Particle[] = [];
  private layout: Layout | null = null;
  private matrix: QRMatrix | null = null;
  private buildKey = '';
  private treeId: string | null = null;
  private palette: ScenePalette | null = null;
  private progress = 0;
  private target = 0;
  private reducedMotion: boolean;
  private dirty = true;
  private raf = 0;
  private last = 0;
  private builds = 0;
  private frames = 0;
  private width = 1;
  private height = 1;
  private resizeObs: ResizeObserver;
  private tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), e: new THREE.Euler() };

  constructor(private host: HTMLElement, opts: { reducedMotion: boolean }) {
    this.reducedMotion = opts.reducedMotion;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.dataset.sceneId = this.id;
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);

    this.scene.add(this.root);
    this.root.scale.setScalar(1);

    // Light: a warm sun from the upper left and a soft sky. A face pointing up
    // receives (hemi + sun·sin(elev)) ≈ π, so top faces show their own colour.
    this.hemi = new THREE.HemisphereLight(0xfff8f0, 0xd9cfbf, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e4, 2.05);
    const elev = THREE.MathUtils.degToRad(60);
    const az = THREE.MathUtils.degToRad(140);
    this.sun.position.set(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az)).multiplyScalar(30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 3;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    const sc = this.sun.shadow.camera;
    sc.left = -9;
    sc.right = 9;
    sc.top = 9;
    sc.bottom = -9;
    sc.near = 1;
    sc.far = 70;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    for (const p of PART_NAMES) this.materials[p] = voxelMaterial(EDGE[p] ?? 0);

    const floorMat = new THREE.ShadowMaterial({ color: 0x5b4634, opacity: 0.16 });
    this.floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), floorMat);
    this.floorShadow.rotation.x = -Math.PI / 2;
    this.floorShadow.receiveShadow = true;
    this.scene.add(this.floorShadow);

    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = -1;
    this.scene.add(this.blob);

    this.petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.petals = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), this.petalMat, 48);
    this.petals.frustumCulled = false;
    this.petals.visible = false;
    this.root.add(this.petals);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  // ── Public API ──

  /**
   * Grows the tree for a code. Only a new link or a new kind of tree rebuilds
   * the voxels; the scene, camera and palette stay as they are.
   */
  setCode(matrix: QRMatrix, tree: TreeSpec = SAKURA, garden: GardenStyle = SAKURA_GARDEN) {
    const key = `${tree.id}|${garden.id}|${matrix.text}`;
    if (key === this.buildKey) return;
    this.buildKey = key;
    this.matrix = matrix;
    this.treeId = tree.id;
    this.layout = buildLayout(matrix, tree, garden);
    this.builds++;
    const scale = WORLD / this.layout.outer;
    this.root.scale.setScalar(scale);

    const { m, q, p, s } = this.tmp;
    for (const part of PART_NAMES) {
      const buf = this.layout.parts[part];
      const old = this.meshes.get(part);
      if (old) {
        this.root.remove(old);
        old.dispose();
      }
      const mesh = new THREE.InstancedMesh(this.box, this.materials[part], Math.max(1, buf.count));
      mesh.count = buf.count;
      mesh.name = part;
      mesh.castShadow = part !== 'tile' && part !== 'mortar' && part !== 'accent';
      mesh.receiveShadow = true;
      for (let k = 0; k < buf.count; k++) {
        const o = k * STRIDE;
        p.set(buf.data[o], buf.data[o + 1], buf.data[o + 2]);
        s.set(buf.data[o + 3], buf.data[o + 4], buf.data[o + 5]);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, buf.data[o + 6]);
        m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.meshes.set(part, mesh);
      this.root.add(mesh);
    }

    const baseY = (-1.7 - 0.55) * scale;
    this.floorShadow.position.y = baseY - 0.002;
    this.blob.position.y = baseY - 0.001;
    this.blob.scale.set(this.layout.outer * scale * 1.45, this.layout.outer * scale * 1.45, 1);
    this.resetParticles();
    if (this.palette) this.applyPalette(this.palette);
    this.dirty = true;
  }

  setPalette(palette: ScenePalette) {
    this.palette = palette;
    this.applyPalette(palette);
    this.dirty = true;
  }

  setView(view: View, opts: { instant?: boolean } = {}) {
    this.target = view === 'qr' ? 1 : 0;
    if (opts.instant || this.reducedMotion) this.progress = this.target;
    this.dirty = true;
  }

  setReducedMotion(on: boolean) {
    this.reducedMotion = on;
    if (on) this.progress = this.target;
    this.dirty = true;
  }

  get view(): View {
    return this.target === 1 ? 'qr' : 'tree';
  }

  debug(): SceneDebug {
    const e = ease(this.progress);
    return {
      id: this.id,
      progress: this.progress,
      eased: e,
      view: this.view,
      settled: this.progress === this.target,
      builds: this.builds,
      paletteKey: this.palette?.key ?? null,
      shadowIntensity: this.sun.shadow.intensity,
      particlesVisible: this.petals.visible,
      cameraPhiDeg: THREE.MathUtils.radToDeg(THREE.MathUtils.lerp(ANGLED.phi, OVERHEAD.phi, e)),
      cameraThetaDeg: THREE.MathUtils.radToDeg(THREE.MathUtils.lerp(ANGLED.theta, OVERHEAD.theta, e)),
      frames: this.frames,
      qrText: this.matrix?.text ?? null,
      qrVersion: this.matrix?.version ?? null,
      treeId: this.treeId,
    };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const mesh of this.meshes.values()) mesh.dispose();
    this.box.dispose();
    Object.values(this.materials).forEach((m) => m.dispose());
    this.petals.geometry.dispose();
    this.petalMat.dispose();
    this.blob.material.map?.dispose();
    this.blob.material.dispose();
    this.floorShadow.material.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  // ── Internals ──

  private onVisibility = () => {
    if (!document.hidden) {
      this.last = 0;
      this.dirty = true;
    }
  };

  private applyPalette(pal: ScenePalette) {
    const colorsFor = (part: PartName): string[] | null => {
      switch (part) {
        case 'leaf':
          return pal.leaf;
        case 'grass':
          return pal.grass;
        case 'blade':
          return pal.blade;
        case 'hedge':
          return pal.hedge;
        case 'trunk':
          return pal.trunk;
        case 'accent':
          return pal.accent;
        case 'fruit':
          return pal.fruit;
        case 'tile':
        case 'mortar':
        case 'rim':
        case 'plinth':
          return pal.ground?.[part] ?? STATIC_COLORS[part] ?? null;
        default:
          return null;
      }
    };
    const { c } = this.tmp;
    for (const part of PART_NAMES) {
      const colors = colorsFor(part);
      const mesh = this.meshes.get(part);
      const mat = this.materials[part];
      if (part === 'accent' || part === 'fruit') {
        if (mesh) mesh.visible = !!colors;
      }
      if (!colors) continue;
      // Ground and stone are light or outside the code; only dark parts get deeper tops.
      const isGround = part === 'tile' || part === 'mortar' || part === 'rim' || part === 'plinth';
      mat.userData.uTopK.value = isGround ? 1 : topFactor(colors);
      if (!mesh || !this.layout) continue;
      const shades = this.layout.parts[part].shade;
      const parsed = colors.map((hex) => new THREE.Color(hex));
      for (let k = 0; k < mesh.count; k++) mesh.setColorAt(k, parsed[shades[k] % parsed.length]);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.hemi.color.set(pal.sky);
    // particles
    const pp = pal.particles;
    if (pp) {
      const parsed = pp.colors.map((hex) => c.clone().set(hex));
      for (let k = 0; k < this.petals.count; k++) this.petals.setColorAt(k, parsed[k % parsed.length]);
      if (this.petals.instanceColor) this.petals.instanceColor.needsUpdate = true;
    }
  }

  private resetParticles() {
    this.particles = [];
    if (!this.layout) return;
    for (let k = 0; k < this.petals.count; k++) {
      this.particles.push(this.spawn(true));
    }
  }

  private spawn(anywhere: boolean): Particle {
    const L = this.layout!;
    const R = L.canopy.radius * 0.95;
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * R;
    const top = L.canopy.bottom + (L.canopy.top - L.canopy.bottom) * 0.55;
    return {
      x: Math.cos(a) * d,
      z: Math.sin(a) * d,
      y: anywhere ? Math.random() * top : top - Math.random() * 2,
      vy: (0.9 + Math.random() * 0.8) * (L.size / 33) * 1.6,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 3,
      drift: 0.6 + Math.random() * 0.8,
    };
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.dirty = true;
  }

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || !this.layout) return;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;

    const before = this.progress;
    if (this.progress !== this.target) {
      const step = dt / DURATION;
      this.progress =
        this.target > this.progress ? Math.min(this.target, this.progress + step) : Math.max(this.target, this.progress - step);
    }
    const moving = before !== this.progress;
    const e = ease(this.progress);

    const particlesOn = !!this.palette?.particles && !this.reducedMotion && e < 0.35;
    if (particlesOn) this.stepParticles(dt, 1 - smooth(0, 0.3, e));
    if (this.petals.visible !== particlesOn) {
      this.petals.visible = particlesOn;
      this.dirty = true;
    }

    if (!moving && !particlesOn && !this.dirty) return;
    this.dirty = false;
    this.frame(e);
    this.renderer.render(this.scene, this.camera);
    this.frames++;
  }

  private frame(e: number) {
    const theta = THREE.MathUtils.lerp(ANGLED.theta, OVERHEAD.theta, e);
    const phi = e >= 1 ? OVERHEAD.phi : THREE.MathUtils.lerp(ANGLED.phi, OVERHEAD.phi, e);
    // Shadows and the floor shadow leave before the camera reaches the top:
    // the scan view shows only lit top faces.
    const shade = 1 - smooth(0.05, 0.75, e);
    this.sun.shadow.intensity = shade;
    this.floorShadow.material.opacity = 0.16 * shade;
    this.blob.material.opacity = 0.55 * shade;
    this.blob.visible = shade > 0;
    this.floorShadow.visible = shade > 0;
    this.fitCamera(theta, phi, THREE.MathUtils.lerp(1.08, 1.07, e));
  }

  private fitCamera(theta: number, phi: number, pad: number) {
    const L = this.layout!;
    const { q, e: euler } = this.tmp;
    euler.set(-phi, theta, 0, 'YXZ');
    q.setFromEuler(euler);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const s = this.root.scale.x;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    const f = L.frame;
    for (let i = 0; i < f.length; i += 3) {
      const x = f[i] * s;
      const y = f[i + 1] * s;
      const z = f[i + 2] * s;
      const u = x * right.x + y * right.y + z * right.z;
      const v = x * up.x + y * up.y + z * up.z;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const cu = (u0 + u1) / 2;
    const cv = (v0 + v1) / 2;
    const aspect = this.width / this.height;
    const halfH = Math.max((v1 - v0) / 2, (u1 - u0) / 2 / aspect) * pad;
    const halfW = halfH * aspect;
    const cam = this.camera;
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.position
      .set(0, 0, 0)
      .addScaledVector(right, cu)
      .addScaledVector(up, cv)
      .addScaledVector(back, 120);
    cam.quaternion.copy(q);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private stepParticles(dt: number, opacity: number) {
    const pal = this.palette!.particles!;
    const { m, q, p, s, e } = this.tmp;
    this.petalMat.opacity = opacity;
    const t = performance.now() / 1000;
    for (let k = 0; k < this.particles.length; k++) {
      let pt = this.particles[k];
      pt.y -= pt.vy * dt;
      pt.x += Math.sin(t * pt.drift + pt.phase) * dt * 0.9;
      pt.z += Math.cos(t * pt.drift * 0.8 + pt.phase) * dt * 0.6;
      if (pt.y < 0.15) pt = this.particles[k] = this.spawn(false);
      e.set(Math.sin(t * pt.spin + pt.phase) * 0.9, t * pt.spin, Math.cos(t * pt.spin * 0.7) * 0.6);
      q.setFromEuler(e);
      p.set(pt.x, pt.y, pt.z);
      s.set(pal.size[0], 1, pal.size[1]);
      m.compose(p, q, s);
      this.petals.setMatrixAt(k, m);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }
}

function blobTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(92, 72, 52, 0.30)');
  g.addColorStop(0.55, 'rgba(92, 72, 52, 0.12)');
  g.addColorStop(1, 'rgba(92, 72, 52, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

