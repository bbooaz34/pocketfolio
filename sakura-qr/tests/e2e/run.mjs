/**
 * End-to-end check of the real thing: the built app in Chromium (WebGL via
 * SwiftShader), driven through its UI, with the overhead view decoded from
 * screenshots of the canvas — not from the encoder.
 *
 *   npm run build && npm run test:e2e
 *
 * Needs Playwright with Chromium (global or local). zxing-cpp (pip install
 * zxing-cpp pillow) is used as a second decoder when Python has it.
 */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'test-results');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/** SUITE=sakura or SUITE=il runs one version only; SUITE=<scenario> runs just that one. */
const SUITE = process.env.SUITE ?? 'all';

const URL_A = 'https://example.com/sakura?bloom=spring&id=42';
const URL_HE = 'https://he.wikipedia.org/wiki/זית_אירופי';
const SPECIES = ['olive', 'oak', 'almond', 'carob', 'palm', 'cypress', 'pomegranate', 'fig'];
const URL_B = 'http://www.wikipedia.org/wiki/Cherry_blossom#Symbolism';
const PALETTES = [
  { season: 'autumn' },
  { season: 'summer' },
  ...['pink', 'violet', 'red', 'orange', 'blue', 'mist'].map((leaf) => ({ season: 'spring', leaf })),
];

const results = [];
const zxingQueue = [];
let failed = 0;

function check(ctx, name, ok, detail = '') {
  results.push({ ctx, name, ok: !!ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} [${ctx}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function jsqrDecode(buf) {
  const png = PNG.sync.read(buf);
  const r = jsQR(new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length), png.width, png.height, {
    inversionAttempts: 'dontInvert',
  });
  return r?.data ?? null;
}

// ── server ──
async function startServer() {
  if (process.env.BASE_URL) return { url: process.env.BASE_URL, stop() {} };
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) throw new Error('Run `npm run build` first.');
  const port = 4179;
  const proc = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  const url = `http://localhost:${port}/`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => proc.kill() };
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  proc.kill();
  throw new Error('preview server did not start');
}

// ── page helpers ──
const debug = (page) => page.evaluate(() => window.__sakura.debug());

async function ready(page) {
  await page.waitForFunction(() => window.__sakura && window.__sakura.debug().frames > 0, null, { timeout: 60000 });
}

/** Run an action, then wait until the scene has rendered a frame after it and is at rest. */
async function act(page, action) {
  const before = (await debug(page)).frames;
  await action();
  await page.waitForFunction((f) => {
    const d = window.__sakura.debug();
    return d.frames > f && d.settled;
  }, before, { timeout: 30000 });
  // one more frame so the compositor shows the final image
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function press(page, touch, selector) {
  if (touch) await page.tap(selector);
  else await page.click(selector);
}

async function enterUrl(page, touch, url) {
  await press(page, touch, '#url-input');
  await page.fill('#url-input', url);
  if (touch) await page.tap('.wordmark'); // commit on blur, like tapping away on a phone
  else await page.press('#url-input', 'Enter');
  await page.waitForFunction((u) => window.__sakura.debug().qrText === u, url, { timeout: 10000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function setView(page, touch, view, via = '.stage') {
  if ((await debug(page)).view === view) return;
  await act(page, () => press(page, touch, via));
}

async function choosePalette(page, touch, p) {
  const isChecked = (sel) => page.getAttribute(sel, 'aria-checked').then((v) => v === 'true');
  const season = `.segmented [data-id="${p.season}"]`;
  if (!(await isChecked(season))) await act(page, () => press(page, touch, season));
  const leaf = p.leaf && `.swatches [data-id="${p.leaf}"]`;
  if (leaf && !(await isChecked(leaf))) await act(page, () => press(page, touch, leaf));
}

const twoFrames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function scanShot(page, ctx, label, expected) {
  const d = await debug(page);
  const file = path.join(OUT, `${ctx}-${label.replace(/[^\w.-]+/g, '_')}.png`);
  const buf = await page.locator('.stage').screenshot({ path: file });
  const text = jsqrDecode(buf);
  check(ctx, `jsQR decodes ${label}`, text === expected, text === expected ? expected : `got ${JSON.stringify(text)}`);
  check(
    ctx,
    `scan view is clean (${label})`,
    d.cameraPhiDeg === 90 && d.shadowIntensity === 0 && !d.particlesVisible,
    `phi=${d.cameraPhiDeg} shadow=${d.shadowIntensity} particles=${d.particlesVisible}`,
  );
  zxingQueue.push({ ctx, label, file, expected });
}

// ── scenarios ──
async function fullRun(browser, ctx, options, touch) {
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ ...options, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await ready(page);

  const first = await debug(page);
  const canvas = await page.$('.stage canvas');
  check(ctx, 'opens on the Autumn tree with the demo seed', first.paletteKey === 'autumn' && first.view === 'tree' && first.qrText === 'https://www.instagram.com/abdou.designn/');
  check(ctx, 'sound is muted by default', (await page.getAttribute('.speaker', 'aria-pressed')) === 'false');

  // layout: the diorama sits above the controls and has room
  const stage = await page.locator('.stage-canvas').boundingBox();
  const hint = await page.locator('.hint').boundingBox();
  const vp = page.viewportSize();
  check(ctx, 'scene is above the controls and on screen', stage.y + stage.height <= hint.y + 1 && stage.height >= 240 && hint.y + hint.height <= vp.height, `scene ${Math.round(stage.height)}px tall, hint at ${Math.round(hint.y)}`);
  await page.screenshot({ path: path.join(OUT, `${ctx}-00-tree.png`) });

  for (const [n, url] of [URL_A, URL_B].entries()) {
    await setView(page, touch, 'tree');
    await enterUrl(page, touch, url);
    check(ctx, `field shows exactly what is encoded (${n ? 'B' : 'A'})`, (await page.inputValue('#url-input')) === url);
    // reveal through the hint on touch for one URL, through the tree otherwise
    await setView(page, touch, 'qr', touch && n === 1 ? '.hint' : '.stage');
    for (const p of PALETTES) {
      await choosePalette(page, touch, p);
      await scanShot(page, ctx, `${n ? 'B' : 'A'}-${p.leaf ? `spring-${p.leaf}` : p.season}`, url);
    }
  }

  // toggle back and forth (including reversing mid-flight): same scene, same palette
  const before = await debug(page);
  const checkedBefore = await page.getAttribute('.swatches [aria-checked="true"]', 'data-id');
  for (let i = 0; i < 6; i++) {
    await press(page, touch, i % 2 ? '.hint' : '.stage');
    await page.waitForTimeout(i === 2 ? 350 : 60); // the third tap lands mid-transition
  }
  await page.waitForFunction(() => window.__sakura.debug().settled, null, { timeout: 30000 });
  const after = await debug(page);
  const sameCanvas = await canvas.evaluate((el, id) => el.isConnected && el.dataset.sceneId === id, first.id);
  const canvases = await page.$$eval('canvas', (els) => els.length);
  check(ctx, 'scene stays mounted across toggles', sameCanvas && canvases === 1 && after.id === first.id, `canvases=${canvases}`);
  check(ctx, 'toggles never rebuild the voxels', after.builds === before.builds, `builds ${before.builds} → ${after.builds}`);
  check(ctx, 'selected palette survives toggles', after.paletteKey === before.paletteKey && (await page.getAttribute('.swatches [aria-checked="true"]', 'data-id')) === checkedBefore, after.paletteKey);
  await setView(page, touch, 'qr');
  await scanShot(page, ctx, 'B-after-toggles', URL_B);
  check(ctx, 'hint offers the way back to the tree', /see the tree/i.test(await page.textContent('.hint')));

  // a bad link keeps the last valid scene
  await setView(page, touch, 'tree');
  check(ctx, 'hint offers the QR from the tree', /QR/i.test(await page.textContent('.hint')));
  await press(page, touch, '#url-input');
  await page.fill('#url-input', 'not a link');
  if (touch) await page.tap('.wordmark');
  else await page.press('#url-input', 'Enter');
  await page.waitForSelector('.url-msg.is-error');
  const msg = await page.textContent('.url-msg');
  const kept = (await debug(page)).qrText;
  check(ctx, 'invalid link shows an error and keeps the last scene', kept === URL_B && (await page.getAttribute('#url-input', 'aria-invalid')) === 'true', msg);
  await setView(page, touch, 'qr');
  await scanShot(page, ctx, 'B-after-invalid', URL_B);
  await page.fill('#url-input', 'ftp://example.com/file');
  await page.press('#url-input', 'Enter');
  check(ctx, 'non-http(s) scheme is refused', (await debug(page)).qrText === URL_B && /http/.test(await page.textContent('.url-msg')));

  // share: native share when present (stubbed), else copy-link
  await page.fill('#url-input', URL_B);
  await page.press('#url-input', 'Enter');
  const hasShare = await page.evaluate(() => typeof navigator.share === 'function');
  if (!hasShare) {
    await press(page, touch, '.share');
    await page.waitForFunction(() => /copied/i.test(document.querySelector('.url-msg').textContent), null, { timeout: 5000 });
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check(ctx, 'share falls back to copying the link', clip === URL_B, clip);
  }

  // sound toggles and stays a toggle
  await press(page, touch, '.speaker');
  check(ctx, 'speaker turns sound on', (await page.getAttribute('.speaker', 'aria-pressed')) === 'true');
  await press(page, touch, '.speaker');
  check(ctx, 'speaker turns sound off again', (await page.getAttribute('.speaker', 'aria-pressed')) === 'false');

  // a shot of the tree in Spring for the README
  await choosePalette(page, touch, { season: 'spring', leaf: 'pink' });
  await setView(page, touch, 'tree');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${ctx}-99-spring-tree.png`) });
  check(ctx, 'no page errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function keyboardRun(browser) {
  const ctx = 'keyboard';
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(BASE);
  await ready(page);
  // Tab from the top of the page to the scene
  let onStage = false;
  for (let i = 0; i < 6 && !onStage; i++) {
    await page.keyboard.press('Tab');
    onStage = await page.evaluate(() => document.activeElement?.classList.contains('stage'));
  }
  check(ctx, 'scene is reachable with Tab', onStage);
  await act(page, () => page.keyboard.press('Enter'));
  check(ctx, 'Enter on the scene reveals the QR', (await debug(page)).view === 'qr');
  await scanShot(page, ctx, 'demo-autumn', 'https://www.instagram.com/abdou.designn/');
  await act(page, () => page.keyboard.press('Space'));
  check(ctx, 'Space returns to the tree', (await debug(page)).view === 'tree');

  await page.focus('.segmented [aria-checked="true"]');
  await act(page, () => page.keyboard.press('Home'));
  check(ctx, 'arrow/Home keys pick a season', (await debug(page)).paletteKey === 'spring-pink');
  await page.keyboard.press('Tab');
  const onSpeaker = await page.evaluate(() => document.activeElement?.classList.contains('speaker'));
  await page.keyboard.press('Tab');
  const onSwatch = await page.evaluate(() => document.activeElement?.getAttribute('data-id'));
  check(ctx, 'Tab moves season → speaker → leaf swatches', onSpeaker && onSwatch === 'pink', `${onSpeaker} ${onSwatch}`);
  await act(page, () => page.keyboard.press('ArrowRight'));
  await act(page, () => page.keyboard.press('ArrowRight'));
  check(ctx, 'arrow keys pick a leaf colour', (await debug(page)).paletteKey === 'spring-red');
  await page.focus('.hint');
  await act(page, () => page.keyboard.press('Enter'));
  await scanShot(page, ctx, 'demo-spring-red', 'https://www.instagram.com/abdou.designn/');
  await page.focus('#url-input');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(URL_A);
  await page.keyboard.press('Enter');
  await page.waitForFunction((u) => window.__sakura.debug().qrText === u, URL_A);
  await twoFrames(page);
  await scanShot(page, ctx, 'typed-A', URL_A);
  await context.close();
}

async function reducedMotionRun(browser) {
  const ctx = 'reduced-motion';
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(BASE);
  await ready(page);
  await page.waitForTimeout(300);
  const f0 = (await debug(page)).frames;
  await page.tap('.stage');
  await page.waitForFunction((f) => window.__sakura.debug().frames > f, f0);
  const d = await debug(page);
  check(ctx, 'switches straight to the top view, no orbit', d.view === 'qr' && d.progress === 1 && d.settled && d.frames - f0 <= 2, `frames used: ${d.frames - f0}`);
  check(ctx, 'no falling petals', !d.particlesVisible);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await scanShot(page, ctx, 'demo-autumn', 'https://www.instagram.com/abdou.designn/');
  await page.tap('.stage');
  await page.waitForFunction(() => window.__sakura.debug().view === 'tree' && window.__sakura.debug().progress === 0);
  check(ctx, 'and straight back', true);
  await context.close();
}

async function nativeShareRun(browser) {
  const ctx = 'native-share';
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  await context.addInitScript(() => {
    window.__shared = null;
    navigator.share = async (data) => {
      window.__shared = data;
    };
    navigator.canShare = () => true;
  });
  const page = await context.newPage();
  await page.goto(BASE);
  await ready(page);
  await enterUrl(page, true, URL_A);
  await page.tap('.share');
  await page.waitForFunction(() => window.__shared !== null);
  const shared = await page.evaluate(() => window.__shared);
  check(ctx, 'share button uses the native share sheet with the link', shared?.url === URL_A, JSON.stringify(shared));
  await context.close();
}


// ── the Israeli version (il.html): Hebrew, right to left, eight trees ──
const IL = () => `${BASE}il.html`;
const hebrew = (s) => /[֐-׿]/.test(s ?? '');

async function chooseSpecies(page, touch, id) {
  const sel = `.species [data-id="${id}"]`;
  if ((await page.getAttribute(sel, 'aria-checked')) === 'true') return;
  await act(page, () => press(page, touch, sel));
  await page.waitForFunction((t) => window.__sakura.debug().treeId === t, id);
}

async function ilFullRun(browser, ctx, options, touch) {
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ ...options, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(IL());
  await ready(page);

  const first = await debug(page);
  const canvas = await page.$('.stage canvas');
  const html = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title }));
  check(ctx, 'page is Hebrew and right-to-left', html.lang === 'he' && html.dir === 'rtl' && hebrew(html.title), JSON.stringify(html));
  check(ctx, 'opens on the olive tree with the demo seed', first.treeId === 'olive' && first.view === 'tree' && first.qrText === 'https://www.instagram.com/abdou.designn/');
  check(ctx, 'sound is muted by default', (await page.getAttribute('.speaker', 'aria-pressed')) === 'false');
  const stage = await page.locator('.stage-canvas').boundingBox();
  const hint = await page.locator('.hint').boundingBox();
  const speaker = await page.locator('.speaker').boundingBox();
  const vp = page.viewportSize();
  check(ctx, 'scene is above the controls, all on screen', stage.y + stage.height <= hint.y + 1 && stage.height >= 230 && speaker.y + speaker.height <= vp.height, `scene ${Math.round(stage.height)}px tall`);
  const icon = await page.locator('.url-icon').boundingBox();
  const input = await page.locator('#url-input').boundingBox();
  const shareBox = await page.locator('.share').boundingBox();
  const inputDir = await page.$eval('#url-input', (el) => getComputedStyle(el).direction);
  check(ctx, 'field is mirrored: link icon on the right, share on the left, link itself left-to-right', icon.x > input.x && shareBox.x < input.x && inputDir === 'ltr');
  const firstChip = await page.locator('.species [data-id="olive"]').boundingBox();
  const secondChip = await page.locator('.species [data-id="oak"]').boundingBox();
  check(ctx, 'species run right to left', firstChip.x > secondChip.x);
  check(ctx, 'hint is in Hebrew', hebrew(await page.textContent('.hint')));
  await page.screenshot({ path: path.join(OUT, `${ctx}-00-olive.png`) });

  for (const [n, url] of [URL_A, URL_HE].entries()) {
    const tag = n ? 'HE' : 'A';
    await setView(page, touch, 'tree');
    await enterUrl(page, touch, url);
    check(ctx, `field shows exactly what is encoded (${tag})`, (await page.inputValue('#url-input')) === url);
    await setView(page, touch, 'qr', touch && n === 1 ? '.hint' : '.stage');
    for (const id of SPECIES) {
      const b0 = (await debug(page)).builds;
      await chooseSpecies(page, touch, id);
      const d = await debug(page);
      if (id !== 'olive' || n === 1) check(ctx, `${id}: grows a new tree, same scene, still from above`, d.builds > b0 && d.id === first.id && d.view === 'qr', `builds ${b0} → ${d.builds}`);
      await scanShot(page, ctx, `${tag}-${id}`, url);
    }
  }

  // toggles: same scene, same tree
  const before = await debug(page);
  for (let i = 0; i < 6; i++) {
    await press(page, touch, i % 2 ? '.hint' : '.stage');
    await page.waitForTimeout(i === 2 ? 350 : 60);
  }
  await page.waitForFunction(() => window.__sakura.debug().settled, null, { timeout: 30000 });
  const after = await debug(page);
  const sameCanvas = await canvas.evaluate((el, id) => el.isConnected && el.dataset.sceneId === id, first.id);
  check(ctx, 'scene stays mounted across toggles', sameCanvas && (await page.$$eval('canvas', (els) => els.length)) === 1 && after.id === first.id);
  check(ctx, 'toggles never rebuild the voxels or change the tree', after.builds === before.builds && after.treeId === before.treeId && after.paletteKey === before.paletteKey, `${before.treeId} → ${after.treeId}`);
  await setView(page, touch, 'qr');
  await scanShot(page, ctx, 'HE-fig-after-toggles', URL_HE);

  // a bad link: Hebrew message, last scene kept
  await setView(page, touch, 'tree');
  await press(page, touch, '#url-input');
  await page.fill('#url-input', 'לא קישור');
  if (touch) await page.tap('.wordmark');
  else await page.press('#url-input', 'Enter');
  await page.waitForSelector('.url-msg.is-error');
  const msg = await page.textContent('.url-msg');
  check(ctx, 'invalid link: Hebrew error, last scene kept', hebrew(msg) && (await debug(page)).qrText === URL_HE && (await page.getAttribute('#url-input', 'aria-invalid')) === 'true', msg);
  await page.fill('#url-input', 'ftp://example.com/file');
  await page.press('#url-input', 'Enter');
  check(ctx, 'non-http(s) scheme is refused in Hebrew', (await debug(page)).qrText === URL_HE && hebrew(await page.textContent('.url-msg')) && /http/.test(await page.textContent('.url-msg')));

  await page.fill('#url-input', URL_HE);
  await page.press('#url-input', 'Enter');
  const hasShare = await page.evaluate(() => typeof navigator.share === 'function');
  if (!hasShare) {
    await press(page, touch, '.share');
    await page.waitForFunction(() => /הועתק/.test(document.querySelector('.url-msg').textContent), null, { timeout: 5000 });
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check(ctx, 'share falls back to copying the link (Hebrew notice)', clip === URL_HE, clip);
  }
  await press(page, touch, '.speaker');
  const on = (await page.getAttribute('.speaker', 'aria-pressed')) === 'true';
  await press(page, touch, '.speaker');
  check(ctx, 'speaker toggles sound on and off', on && (await page.getAttribute('.speaker', 'aria-pressed')) === 'false');

  // tree shots for the README
  for (const id of ['olive', 'almond', 'palm', 'cypress']) {
    await chooseSpecies(page, touch, id);
    await setView(page, touch, 'tree');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${ctx}-99-${id}.png`) });
  }
  check(ctx, 'no page errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function ilKeyboardRun(browser) {
  const ctx = 'il-keyboard';
  console.log(`\n${ctx}`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(IL());
  await ready(page);
  let onStage = false;
  for (let i = 0; i < 6 && !onStage; i++) {
    await page.keyboard.press('Tab');
    onStage = await page.evaluate(() => document.activeElement?.classList.contains('stage'));
  }
  check(ctx, 'scene is reachable with Tab', onStage);
  const f0 = (await debug(page)).frames;
  await page.keyboard.press('Enter');
  await page.waitForFunction((f) => window.__sakura.debug().frames > f, f0);
  const d = await debug(page);
  check(ctx, 'Enter reveals the QR; with reduced motion it cuts straight to the top', d.view === 'qr' && d.progress === 1 && !d.particlesVisible);
  await twoFrames(page);
  await scanShot(page, ctx, 'demo-olive', 'https://www.instagram.com/abdou.designn/');

  await page.focus('.species [aria-checked="true"]');
  await act(page, () => page.keyboard.press('ArrowLeft'));
  check(ctx, 'ArrowLeft moves forward in right-to-left (olive → oak)', (await debug(page)).treeId === 'oak');
  await act(page, () => page.keyboard.press('ArrowRight'));
  check(ctx, 'ArrowRight moves back (oak → olive)', (await debug(page)).treeId === 'olive');
  await act(page, () => page.keyboard.press('End'));
  check(ctx, 'End picks the last tree (fig)', (await debug(page)).treeId === 'fig');
  await twoFrames(page);
  await scanShot(page, ctx, 'demo-fig', 'https://www.instagram.com/abdou.designn/');
  await page.keyboard.press('Tab');
  check(ctx, 'Tab moves from the trees to the speaker', await page.evaluate(() => document.activeElement?.classList.contains('speaker')));
  await context.close();
}

// ── main ──
const server = await startServer();
const BASE = server.url;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const SMALL = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const SCENARIOS = [
  ['sakura', 'mobile-pixel7', () => fullRun(browser, 'mobile-pixel7', { ...devices['Pixel 7'] }, true)],
  ['sakura', 'mobile-small-375', () => fullRun(browser, 'mobile-small-375', SMALL, true)],
  ['sakura', 'desktop-1440', () => fullRun(browser, 'desktop-1440', DESKTOP, false)],
  ['sakura', 'keyboard', () => keyboardRun(browser)],
  ['sakura', 'reduced-motion', () => reducedMotionRun(browser)],
  ['sakura', 'native-share', () => nativeShareRun(browser)],
  ['il', 'il-mobile-pixel7', () => ilFullRun(browser, 'il-mobile-pixel7', { ...devices['Pixel 7'] }, true)],
  ['il', 'il-mobile-small-375', () => ilFullRun(browser, 'il-mobile-small-375', SMALL, true)],
  ['il', 'il-desktop-1440', () => ilFullRun(browser, 'il-desktop-1440', DESKTOP, false)],
  ['il', 'il-keyboard', () => ilKeyboardRun(browser)],
];
try {
  // SUITE = all | sakura | il | one scenario's name
  for (const [suite, name, run] of SCENARIOS) {
    if (SUITE === 'all' || SUITE === suite || SUITE === name) await run();
  }
} finally {
  await browser.close();
  server.stop();
}

// second decoder over every scan screenshot
console.log('\nzxing-cpp');
const z = spawnSync('python3', ['-I', path.join(ROOT, 'tests/e2e/decode_zxing.py'), ...zxingQueue.map((q) => q.file)], { encoding: 'utf8' });
if (z.status === 3 || z.error) {
  console.log('  – skipped: python3 with zxing-cpp and pillow not available');
  results.push({ ctx: 'zxing', name: 'second decoder', ok: true, detail: 'skipped (zxing-cpp not installed)' });
} else {
  const byFile = new Map(z.stdout.trim().split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return [j.file, j.texts]; }));
  for (const q of zxingQueue) {
    const texts = byFile.get(q.file) ?? [];
    check(q.ctx, `zxing decodes ${q.label}`, texts.length === 1 && texts[0] === q.expected, texts.length === 1 && texts[0] === q.expected ? '' : JSON.stringify(texts));
  }
}

const passed = results.filter((r) => r.ok).length;
const decodes = results.filter((r) => /decodes/.test(r.name));
const report = [
  `# Sakura QR and עץ QR — end-to-end report (suite: ${SUITE})`,
  ``,
  `${passed}/${results.length} checks passed. ${decodes.filter((r) => r.ok).length}/${decodes.length} screenshot decodes matched the exact input.`,
  ``,
  `| context | check | result | detail |`,
  `|---|---|---|---|`,
  ...results.map((r) => `| ${r.ctx} | ${r.name} | ${r.ok ? 'pass' : '**FAIL**'} | ${String(r.detail).replace(/\|/g, '\\|').slice(0, 120)} |`),
  ``,
].join('\n');
fs.writeFileSync(path.join(OUT, 'report.md'), report);
console.log(`\n${passed}/${results.length} checks passed — report in test-results/report.md`);
process.exit(failed ? 1 : 0);
