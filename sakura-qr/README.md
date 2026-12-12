# Sakura QR

Type a link and it grows into a voxel sakura tree on a small stone garden tile.
Tap the tree and the camera swings up over the same scene until it looks straight
down. From up there the crown, trunk, grass and hedges line up into a real QR
code that scans to your link.

![The reveal: one scene, the camera rising from the angled view to straight overhead](docs/reveal.png)

![On a phone: the Autumn tree it opens on, a pink Spring tree, and the same Spring scene from above](docs/phone.png)

Made after [@abdou.designn](https://www.instagram.com/abdou.designn/)'s Sakura QR
reel. Their profile link is the demo's starting link. Type any other link to
replace it.

## Run it

Needs Node 22.18 or newer.

```sh
cd sakura-qr
npm install
npm run dev          # http://localhost:5173 (also on your LAN, so you can open it on a phone)
```

Production build:

```sh
npm run build        # type-checks, then writes dist/
npm run preview      # serves dist/ at http://localhost:4173
```

`dist/` is static and uses relative paths, so it runs from any folder or host.
To open the demo with a link already filled in, add it to the address as `?url=`,
for example `?url=https://example.com`.

## Using it

- **Tap the tree** or the hint under it to reveal the QR. Tap again to go back.
  The scene is a button, so <kbd>Tab</kbd> to it and press <kbd>Enter</kbd> or
  <kbd>Space</kbd> on a keyboard.
- **Link field.** The link is checked when you press Enter or leave the field.
  Only `http://` and `https://` links work. A bare domain such as `example.com`
  gets `https://` added, and the field shows the exact text being encoded. If the
  link is invalid, you get an error and the last good tree stays.
- **Share (red button).** Opens the phone's share sheet. Where there isn't one,
  it copies the link.
- **Spring / Summer / Autumn.** Changes the colours, the fallen petals or leaves
  and the falling particles. The QR payload and its pattern never change. Spring
  adds a LEAVES row with six crown colours. Arrow keys move within both groups.
- **Speaker.** Off by default. When on, it plays a soft breeze and wind chimes
  synthesised in the browser (no audio files).
- **Reduced motion.** If your system asks for less motion, the view switches
  instantly instead of orbiting, and no petals fall.

## How it works

`src/qr.ts` encodes the link with [`qrcode`](https://github.com/soldair/node-qrcode).
It uses error-correction level Q and at least version 3, so every code has an
alignment pattern. That one matrix is the source of truth for the whole scene.

`src/scene/layout.ts` turns the matrix into voxels, with one rule: anything that
looks dark from above stands only inside the footprint of a dark module. That
covers crown cubes, trunk, branches, grass, hedges and fallen petals.

- **Light modules.** Only their off-white ground tile, at any height, including
  the 4-module quiet zone.
- **Finder and alignment patterns.** Trimmed hedges: grass-green in Spring and
  Summer, muted gold in Autumn.
- **Crown.** A cluster of ellipsoid blobs, sampled only over dark data and
  timing modules away from the function patterns.
- **Trunk.** A tapering, stepped stack on the dark modules nearest the centre.
  Its branches climb outward only across dark modules that sit under the crown.
- **Seams.** Dark surfaces fill their whole module, so no pale seams show from
  above. Shaded cube edges keep the tiny-cube look.

`src/scene/SakuraScene.ts` draws everything as instanced boxes in Three.js. One
scene stays mounted for the life of the page. A new link swaps the instance data;
a season swaps instance colours and two uniforms. The reveal is an orthographic
camera orbiting the same scene: azimuth 45° → 0° and elevation 31° → exactly 90°,
eased over 1.5 s, reversible mid-flight. The camera re-fits every frame, so the
whole tile with its quiet zone stays in view.

What keeps it scannable:

- **Top faces.** Faces that point up are darkened per palette until their
  luminance is at most 0.2. A pastel crown keeps pastel sides while the faces a
  scanner sees stay dark, even for pale blue-gray.
- **Shadows.** The sun's shadows and the floor shadow fade out before the camera
  reaches the top.
- **Particles.** Falling petals and leaves are hidden in the scan view.

Without WebGL, the app shows the same matrix as a flat code and says why.

## What was tested

`npm test` runs the unit tests (`tests/unit`, Node's test runner). For the sakura
they use four links, from a 12-character URL to a long GitHub link:

- Every dark voxel lies inside exactly one dark module.
- A CPU top-down projection of the scene equals the QR matrix exactly, and
  jsQR decodes it.
- A 6×6-per-module raster of the top view: dark modules fully covered, light
  modules fully clear.
- Finder, timing and alignment patterns are intact.
- Seasons never move a voxel.
- URL validation.

The same footprint, projection and coverage checks run for each of the eight
Israeli trees on four links: a Hebrew one, a 12-character one, and a long one whose
QR has an alignment pattern in the middle of the tree. A further test checks that
the species really differ (the cypress is taller, the olive wider, which ones bear
fruit). 63 unit tests in all.

`npm run build && npm run test:e2e` runs both built pages in Chromium (WebGL through
SwiftShader), driving it through its UI. It decodes **screenshots of the rendered
canvas** with two independent decoders, jsQR and
[zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (`pip install zxing-cpp pillow`).
Each decoded text must equal the exact input. It writes the screenshots and a
report to `test-results/`. `SUITE=sakura` or `SUITE=il` runs one page only.

| Run | What it covers |
|---|---|
| Pixel 7 (touch) and a 375×667 phone (touch) | Two links (https with a query string; http with a `#fragment`) entered by typing and tapping away. Each decoded overhead in all 8 palettes (Autumn, Summer, Spring × 6 leaf colours). Six quick toggles including a mid-transition reversal: same canvas, no rebuild, palette kept, still decodes. An invalid link and an `ftp://` link keep the last scene. Copy-link fallback. Speaker toggle. The scene sits above the controls. |
| Desktop 1440×900 at 1× pixel ratio (mouse) | The same set, with Enter to submit. |
| Keyboard only | Tab to the scene; Enter reveals and Space returns. Home and arrow keys on the season group. Tab to the speaker and the leaf swatches; arrow keys pick a colour. A link typed and submitted with Enter decodes. |
| Reduced motion | A tap jumps straight to the top view in one frame, without particles, and decodes. |
| Native share | A stubbed `navigator.share` receives the current link. |
| עץ QR on Pixel 7, a 375×667 phone and desktop 1440×900 | Hebrew and right-to-left page; mirrored field with the link itself left-to-right; trees ordered right to left. Two links (an https link with a query string, and a Hebrew Wikipedia link) × all eight trees, each decoded from above after switching tree in the top view. Each switch grows a new tree in the same scene. Toggles keep the scene and the tree. Hebrew error messages, including for `ftp://`; the last scene is kept. Copy-link fallback with a Hebrew notice. Speaker toggle. |
| עץ QR keyboard, reduced motion | Tab to the scene; Enter cuts straight to the top view and decodes. ← moves forward through the trees, → moves back, End picks the last; the fig decodes. Tab on to the speaker. |

Last run: **490/490 checks passed** (232 for Sakura QR, 258 for עץ QR). 111
overhead screenshots each decoded to the exact link by both decoders (222
decodes, 106 of them of Israeli trees). Separately, a 400-character link
(QR version 19, 93 modules) decoded with both decoders on a Pixel 7 and a 375 px
phone. The no-WebGL fallback was checked with WebGL disabled; it decodes.

Not tested here:

- Pointing a real phone camera at a real screen.
- Safari/WebKit and real mobile GPUs.
- The real native share sheet.
- Whether the sound is actually audible.

The 400-character link builds about 68k cubes and took about 3.5 s to redraw in
software rendering. Typical links (version 4, 33 modules) use about 5k.

## עץ QR — the Israeli version

**גרסה ישראלית:** קישור הופך לעץ ארץ־ישראלי מקוביות, ובמבט מלמעלה העץ הוא קוד QR
שאפשר לסרוק. הממשק בעברית, מימין לשמאל.

`il.html` is a second page from the same code: a Hebrew, right-to-left interface
where the link grows one of eight trees common in Israel. Open it at
`http://localhost:5173/il.html` (dev) or `dist/il.html` (build). Add `?tree=` to
choose the tree, for example `?tree=almond`, as well as `?url=`.

![The eight trees, each grown from the same link](docs/il-trees.jpg)

![On a phone: the olive it opens on, the almond in bloom, and the almond from above](docs/il-phone.png)

| Tree | Shape |
|---|---|
| זית · olive (*Olea europaea*) | Low, wide, layered silver-green crown on three twisting stems; olives |
| אלון · Palestine oak (*Quercus calliprinos*) | Dense, dark, lumpy dome; heavy limbs; acorns |
| שקדיה · almond (*Prunus dulcis*) | In bloom: an airy pink-white cloud with its dark branches showing through; falling petals |
| חרוב · carob (*Ceratonia siliqua*) | Very dense, dark dome that reaches low; long hanging pods |
| תמר · date palm (*Phoenix dactylifera*) | Tall ringed trunk, fifteen drooping fronds, date clusters |
| ברוש · cypress (*Cupressus sempervirens*) | Three narrow flames in a row |
| רימון · pomegranate (*Punica granatum*) | Rounded shrub on thin stems, red fruit in its surface |
| תאנה · fig (*Ficus carica*) | Broad, light-green crown on smooth grey limbs; figs |

The garden is local too: Jerusalem-stone tiles and a golden limestone rim. The
finder patterns are basalt dry-stone walls with rosemary inside, and red anemones
grow in the grass. The rosemary is kept nearly as dark as the basalt. With paler
sage in the centres, jsQR lost the finder patterns on a 1280×800 screen. The chimes use a Hijaz scale. Errors, notices and labels are in
Hebrew. The link field stays left-to-right inside the right-to-left layout, and
arrow keys in the tree picker follow the reading direction (← moves forward).
Hebrew links such as `https://he.wikipedia.org/wiki/זית_אירופי` are encoded
exactly as typed, as UTF-8.

How the trees are grown: `src/scene/grow.ts` holds the building blocks (crown
blobs, stems that climb only over dark modules, root flares, hanging and surface
fruit). `src/scene/trees.ts` describes each species with them, and the sakura is
one of those descriptions. Every species keeps the same rule as the sakura, and the
same tests check it: anything dark stands inside a dark module and covers it edge
to edge.

## Files

```
src/qr.ts                   encoder wrapper + module classification
src/url.ts                  http(s) validation (error codes for other languages)
src/palettes.ts             seasons, leaf swatches, scan-contrast maths
src/scene/grow.ts           tree-growing building blocks on the voxel grid
src/scene/trees.ts          tree shapes: sakura and the eight Israeli trees
src/scene/layout.ts         matrix + tree → voxel layout (pure, unit-tested)
src/scene/SakuraScene.ts    Three.js scene, camera reveal, particles
src/audio.ts                optional Web Audio ambience
src/App.tsx                 Sakura QR UI: field, share, seasons, leaves, speaker
il.html, src/il/            עץ QR: Hebrew UI, species, palettes, pixel icons
tests/unit/                 layout / projection / validation tests, every tree
tests/e2e/                  Playwright run + screenshot decoding, both pages
```
