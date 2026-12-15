# src/render – 3D scene ("Dither-Orrery")

Three.js (WebGL 2) scene behind the contract in `types.ts`. The scene only reads a `SceneView`
each frame and receives `SceneEvent`s; it never changes game state.

## Use

```ts
import { createScene } from "./render/scene.ts";
const scene = createScene(hostElement, { onTap, onFlareClick, onInput });
if (!scene.ok) showHint("3D view not supported on this device"); // a still 2D engraving is shown
requestAnimationFrame(function loop(now) { scene.frame(view, now); requestAnimationFrame(loop); });
scene.event({ type: "ringClosed", ring: 7 });
host.setAttribute("aria-label", scene.describe(view));
```

- The scene appends its own `<canvas>` (absolutely positioned) to `host` and follows its size with a
  `ResizeObserver` (`device-pixel-content-box`, fallback CSS size × DPR; also reacts to DPR changes).
  Give `host` a size; if it is `position: static` it is set to `relative`.
- Board pixel `p = max(1, round(2·DPR))` device pixels. Canvas is rounded down to a multiple of `p`,
  its CSS size is computed back from device pixels. Render target = canvas / p.
- Test page: `npx vite` → `/render-test.html` (switches, URL params such as
  `?phase=5&star=4&closed=6&fill=0.4&coverage=0.5&final=1&flare=1&paper=1&reduced=1&anchor=0&t=42&ui=0`,
  and `open, lights, beam, ghost, ghostFill, hl, inset=t,r,b,l, keepfit, credits, gl=0, glfail=shader`;
  `window.__scene` is the handle, `__renderDebug.measureEarth()` the Earth disc and ink share).
  Screenshots: `node tools/render-shot.mjs [baseUrl] [filter] [outDir]` (devices x states).
  E2E: `tests/e2e/scene.spec.ts`.

## Field, camera, 2D layers (plan 3.5, team C)

- `setSafeArea(insets, { keepFit })`: margins covered by DOM (radio line top 34, scale right 28/40,
  sheet bottom). The camera uses `setViewOffset` so the board target sits at its field fraction
  (`Board.ax/ay`), the distance makes `fit` fill half the short side of the field (`fieldCamera` in
  `camera.ts`, tested in `camera.test.ts`). `keepFit`: distance of the field without the sheet, only
  the image moves; changes step in 3 x 80 ms. Render targets still cover the whole canvas.
- Every board has two `PixLayer`s (`tafeln/layer.ts`): a 1-bit buffer in board px uploaded as a
  texture, drawn behind the 3D objects (Earth, sun rim, outlines, moon surface) and on top (beam,
  corner brackets, Earth marker). The painters live in `paint/` and are shared with the fallback, so
  WebGL and fallback frame the scene the same way.
- Earth (`paint/earth.ts`): land masks from Natural Earth (public domain, `paint/landdata.ts`, 1 deg
  world + 0.1 deg North Atlantic/Scandinavia), day crescent right (land 75 %, ocean 50 % raster),
  twilight 25 %, 1 px contour, night coast dotted, 3 cloud bands, 400 lights in fixed order (Kiruna
  first), count from `earthLights` (default 0.3 when the view has none).
- Boards: 1 satellite (folded until `panelOpen`, unfolds in 3 steps, Earth top at 0.62, beam,
  ghost, brackets), 2 station (60 % wide, Earth lower quarter, satellites as dots, ghost), 3 Moon
  surface (horizon 0.66, rovers, mass driver, plants, Earth top left), 4 belt (+ Earth marker),
  5 star (+ Earth marker, gap in the final act towards Earth, dark sun with ink rim when done,
  credits camera from the star to Earth with `creditsT`). `showEarth` cuts to the globe.

## Modes and fallback (plan 5.1, 5.2)

One handle per session; `mode` is `webgl` or `fallback`, `onModeChange` / `onFallback` report changes
(asynchronously). Reasons: `nogl` and `shader` (checked with `LINK_STATUS` after the first frame of
every board and the output pass) and `forced` (`?gl=0`) are permanent; `timeout` (8 s of visible time
from the first frame without a picture), `blank` (probe pixel exactly black) and `lost` switch back.
Lost context: same canvas on `webglcontextrestored`; 3 s visible without it: new canvas and context;
2 losses in 60 s: fallback until reload. `?glfail=shader` breaks every board and the output pass.
`techInfo()` reports mode, reason, renderer, shader log, probe pixel, DPR, board px. The fallback
(`fallback.ts`) draws the phase picture in Canvas 2D (at most 4 times per second), taps call `onTap`,
the flare has a 32 CSS px hit area. `focusRect()` / `flareRect()` work in both modes.

## Input (on the canvas, `touch-action: none`)

- Drag (mouse / one finger): rotate, yaw free, pitch ±60°, inertia 0.9 per 60 Hz frame. Rotation starts
  after 6 px movement, so taps stay taps.
- Wheel / pinch / `zoomBy(f)`: zoom 0.6–1.6 inside a board; pushing further at the edge switches to the
  previous board (zoom in) or the next board (zoom out), never beyond `maxPhase`.
- Tap (< 6 px): `cb.onTap()` (every tap); on the flare arc (32 CSS px tolerance) `cb.onFlareClick()`
  instead. During the 4 s phase transition a tap also skips it. Every input calls `cb.onInput()`.
- 20 s without input: camera eases back to the standard view of the current phase board, then drifts
  0.5°/s (no drift with reduced motion).
- `showBoard(p)` jumps to an earlier board (clamped to 1..maxPhase), `board()` returns the shown board.

## Events

| Event | Picture |
|---|---|
| `phaseChanged` | 4 s: old board zooms out (log, 0–2.5 s), new board appears by Bayer dissolve (1.5–3 s) while settling from 2.5× zoom. Reduced motion: 0.6 s soft cross-fade |
| `tap` | panels (board 1) / station (board 2) flash accent 80 ms |
| `purchase`, `milestone` | object of that building flashes (matched by keywords in the id: cell, wing, smallsat, module, mirror, rover, driver, plant, foundr, tug, miner, factor, calib) |
| `ringClosed` | light run once around that ring (1.2 s, also for `companion`), scene "breathes" 1→1.02→1 in 0.8 s |
| `factoryMilestone` | factory points on Mercury flicker once |
| `flareCaught` | one frame accent raster over the ground (not with reduced motion) |
| `flareSpawned`, `finalActBegan`, `starWrapped` | shown from the view state (flare arc while `flareLeft > 0`, shell / dark disc) |

## Quality

`view.quality` (low / medium / high) sets sail points = 0.08 / 0.10 / 0.15 × board pixels (rings use at
most ~1.15 points per pixel of circumference, more is invisible). Low renders at ~30 fps. A governor
measures CPU time around `renderer.render`; above 12 ms for 3 s it lowers its own cap one level, never
raises it (effective quality = min(view, cap)). `setIdle(true)`: renders about 30 fps (every n-th rAF,
n from the measured rAF rate), except during transitions, flares and the final act. Hidden tab: no
rendering.

## Raster

Every material writes a colour index (0 ground, 1 ink, 2 accent) into the small render target; the
output pass maps it to `view.palette` and scales with `texelFetch` (NEAREST). Spheres are drawn
analytically from their projected outline; their Bayer / hatch cells are anchored to the rounded centre
(`renderDebug.anchored = false` or `?anchor=0` switches to a plain screen raster). Points are snapped to
board pixels. A/B result (camera drag, moon board): after the best 1-px shift both variants leave the same
residual (~3,000 changed px per frame), the anchored variant moves bodies as rigid pixel sprites instead of
letting the pattern slide under them, so it stays the default.

## Known limits

- Background stars, flare arc and transitions use `nowMs` from `frame()`; with a frozen clock the flare
  does not rise.
- No "×N" counter for > 30 station modules and no foundry number on hover (needs text / hover in the UI).
- No lock symbol at ring 8 for star 3 (the view has no "graphene researched" flag).
- Red giant: no white-dwarf collapse animation after wrapping (shows the dark disc like every star).
- `describe()` is English only.
