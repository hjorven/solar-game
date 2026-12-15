// 2D parts of the boards in board pixels (plan 3.5 framing, 4.5 picture), shared by the WebGL
// boards (texture layers) and the fallback picture (5.2). All positions are fractions of the
// visible field so WebGL and fallback frame the scene the same way.
import type { SceneView } from "../types.ts";
import { lightCount, paintEarth, type EarthOpts, type EarthStats } from "./earth.ts";
import { A, bayer, G, I, PixBuf, T, type Rect } from "./pixbuf.ts";

export interface Field extends Rect {
  /** size of the field that sets the scale (field without the sheet, keepFit) */
  sw: number;
  sh: number;
}

export const short = (f: Field) => Math.min(f.sw, f.sh);
export const portrait = (f: Field) => f.sw <= f.sh;
export const fx = (f: Field, a: number) => f.x + a * f.w;
export const fy = (f: Field, a: number) => f.y + a * f.h;

/** defaults of the optional view fields (team-c brief) */
export function lightsOf(v: SceneView): number {
  return v.earthLights ?? 0.3;
}

const D2R = Math.PI / 180;
const KIRUNA = { lat: 67.855, lon: 20.225 };
/** sun direction (view space) for Earth on boards 1, 2 and the cut: day crescent on the right */
export const EARTH_SUN: [number, number, number] = [0.86, 0.1, -0.3];

/** lat0/lon0 so that Kiruna appears at view normal (nx, ny) with north up */
export function orientFor(nx: number, ny: number, p = KIRUNA): { lat0: number; lon0: number } {
  const phi = p.lat * D2R;
  const cphi = Math.cos(phi);
  const s = Math.max(-0.98, Math.min(0.98, nx / cphi));
  const lon0 = p.lon - Math.asin(s) / D2R;
  const c = cphi * Math.cos(Math.asin(s));
  const A0 = Math.sin(phi);
  const m = Math.hypot(A0, c);
  const delta = Math.atan2(c, A0);
  const lat0 = (Math.acos(Math.max(-1, Math.min(1, ny / m))) - delta) / D2R;
  return { lat0, lon0 };
}

// ---------------------------------------------------------------- Earth placements
export interface EarthPlace {
  cx: number;
  cy: number;
  R: number;
  lat0: number;
  lon0: number;
}

/** Earth on board 1: top of the disc at 0.62 of the field, Kiruna under the satellite */
export function earthPlace1(f: Field): EarthPlace {
  const R = Math.max(20, 0.85 * Math.max(f.sw, f.sh * 0.9));
  const top = fy(f, 0.62);
  const cx = fx(f, 0.55), cy = top + R;
  const kx = fx(f, 0.42), ky = top + 0.42 * (f.y + f.h - top);
  const o = orientFor((kx - cx) / R, (cy - ky) / R);
  return { cx, cy, R, ...o };
}

/** Earth on board 2: lower quarter of the field */
export function earthPlace2(f: Field): EarthPlace {
  const R = Math.max(20, 1.25 * Math.max(f.sw, f.sh * 0.9));
  const top = fy(f, 0.76);
  const cx = fx(f, 0.5), cy = top + R;
  const kx = fx(f, 0.5), ky = top + 0.5 * (f.y + f.h - top);
  const o = orientFor((kx - cx) / R, (cy - ky) / R);
  return { cx, cy, R, ...o };
}

/** Earth seen from the Moon (board 3): top left, 18 % of the short side */
export function earthPlace3(f: Field): EarthPlace {
  const R = Math.max(5, 0.09 * short(f));
  return { cx: fx(f, 0.2), cy: fy(f, 0.22), R, lat0: 38, lon0: 12 };
}

/** full Earth for the cut (showEarth) and the end of the credits */
export function earthPlaceCut(f: Field, scale = 0.36): EarthPlace {
  const R = Math.max(6, scale * short(f));
  const o = orientFor(-0.12, 0.55);
  return { cx: fx(f, 0.5), cy: fy(f, 0.52), R, ...o };
}

export function drawEarth(buf: PixBuf, e: EarthPlace, v: SceneView, t: number, clip: Rect, extra: Partial<EarthOpts> = {}): EarthStats {
  const cloud = v.reducedMotion ? 0 : Math.floor(t) * (114.6 / Math.max(20, e.R));
  return paintEarth(buf, e.cx, e.cy, e.R, { lat0: e.lat0, lon0: e.lon0, sun: EARTH_SUN, lights: lightsOf(v), cloud, ...extra }, clip);
}

// ---------------------------------------------------------------- sun rim (board 1)
export function sunPlace1(f: Field): { cx: number; cy: number; r: number } {
  const r = Math.max(6, 0.12 * short(f));
  return { cx: f.x + f.w + r * 0.12, cy: f.y - r * 0.12, r };
}

/** accent disc with a raster corona, clipped to the field */
export function paintSun(buf: PixBuf, cx: number, cy: number, r: number, clip: Rect, t: number, reduced: boolean): void {
  const R = r * 2.1;
  const x0 = Math.max(Math.floor(clip.x), Math.floor(cx - R)), x1 = Math.min(Math.ceil(clip.x + clip.w), Math.ceil(cx + R), buf.w);
  const y0 = Math.max(Math.floor(clip.y), Math.floor(cy - R)), y1 = Math.min(Math.ceil(clip.y + clip.h), Math.ceil(cy + R), buf.h);
  const br = reduced ? 1 : 1 + 0.08 * Math.sin(t * Math.PI * 2 * 0.1);
  for (let y = Math.max(0, y0); y < y1; y++)
    for (let x = Math.max(0, x0); x < x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy) / r;
      const th = bayer(x, y);
      if (d <= 1) {
        buf.data[y * buf.w + x] = d > 1 - 1.2 / r || 0.86 > th ? A : G;
      } else {
        const ang = Math.atan2(dy, dx);
        const streak = 0.75 + 0.25 * Math.sin(ang * 9 + Math.sin(ang * 3) * 2);
        const lvl = 0.5 * Math.exp(-(d - 1) * 3.6) * streak * br;
        if (lvl > th) buf.data[y * buf.w + x] = A;
      }
    }
}

// ---------------------------------------------------------------- ghost outline of the next project
export type GhostKind = NonNullable<SceneView["ghost"]>;

export function ghostRect(f: Field, kind: GhostKind, ax: number, ay: number): Rect {
  const s = short(f);
  const w = kind === "station" ? 0.2 * s : kind === "moon" ? 0.16 * s : kind === "belt" ? 0.2 * s : 0.12 * s;
  const h = kind === "station" ? 0.13 * s : kind === "belt" ? 0.12 * s : w;
  return { x: Math.round(fx(f, ax) - w / 2), y: Math.round(fy(f, ay) - h / 2), w: Math.round(w), h: Math.round(h) };
}

/** dashed outline, raster fill by `fill` (0..1, 50 % raster when full) */
export function paintGhost(buf: PixBuf, kind: GhostKind, r: Rect, fill: number, t: number): void {
  const shapes: { inside: (x: number, y: number) => boolean }[] = [];
  const dash = 2;
  const ph = Math.floor(t * 4) % 4;
  const fillD = Math.max(0, Math.min(1, fill)) * 0.5;
  const fillIn = (inside: (x: number, y: number) => boolean) => {
    if (fillD <= 0) return;
    for (let y = r.y - 2; y < r.y + r.h + 2; y++)
      for (let x = r.x - 2; x < r.x + r.w + 2; x++) if (inside(x, y) && fillD > bayer(x, y)) buf.set(x, y, I);
  };
  if (kind === "station") {
    const cy = r.y + Math.floor(r.h / 2);
    const coreW = Math.max(4, Math.floor(r.w * 0.36)), coreH = Math.max(3, Math.floor(r.h * 0.26));
    const cx0 = r.x + Math.floor((r.w - coreW) / 2);
    const pw = Math.max(3, Math.floor(r.w * 0.24)), ph2 = Math.max(4, Math.floor(r.h * 0.9));
    const rects: Rect[] = [
      { x: cx0, y: cy - Math.floor(coreH / 2), w: coreW, h: coreH },
      { x: r.x, y: cy - Math.floor(ph2 / 2), w: pw, h: ph2 },
      { x: r.x + r.w - pw, y: cy - Math.floor(ph2 / 2), w: pw, h: ph2 },
    ];
    for (const q of rects) shapes.push({ inside: (x, y) => x > q.x && x < q.x + q.w - 1 && y > q.y && y < q.y + q.h - 1 });
    for (const s of shapes) fillIn(s.inside);
    for (const q of rects) buf.frame(q.x, q.y, q.w, q.h, I, dash, ph);
    buf.line(r.x + pw, cy, cx0 - 1, cy, I, dash, ph);
    buf.line(cx0 + coreW, cy, r.x + r.w - pw - 1, cy, I, dash, ph);
  } else if (kind === "moon") {
    const R = r.w / 2, cx = r.x + R, cy = r.y + R;
    const inside = (x: number, y: number) => {
      const a = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R - 1;
      const b = Math.hypot(x + 0.5 - (cx - R * 0.45), y + 0.5 - (cy - R * 0.1)) < R * 0.92;
      return a && !b;
    };
    fillIn(inside);
    buf.circle(cx, cy, R, I, dash);
  } else if (kind === "belt") {
    const rocks: [number, number, number][] = [[0.22, 0.6, 0.2], [0.58, 0.35, 0.16], [0.85, 0.7, 0.12]];
    for (const [ax, ay, rr] of rocks) {
      const cx = r.x + ax * r.w, cy = r.y + ay * r.h, R = Math.max(2, rr * r.w);
      fillIn((x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R - 1);
      buf.circle(cx, cy, R, I, dash);
    }
  } else {
    const R = r.w / 2, cx = r.x + R, cy = r.y + R;
    fillIn((x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R - 1);
    buf.circle(cx, cy, R, I, dash);
  }
}

// ---------------------------------------------------------------- brackets (highlight)
/** four corner brackets of 8 board px, jumping twice per second between two positions */
export function paintBrackets(buf: PixBuf, r: Rect, t: number, reduced: boolean): void {
  const gap = reduced ? 3 : Math.floor(t * 2) % 2 === 0 ? 2 : 5;
  buf.brackets(r, 8, I, gap);
}

// ---------------------------------------------------------------- Earth marker (boards 4 and 5)
/** 3x3 ink point with a ring of accent pixels for the lights; `spot` = single accent spot (final picture) */
export function paintEarthMarker(buf: PixBuf, x: number, y: number, lights: number, spot = false): void {
  x = Math.round(x);
  y = Math.round(y);
  if (spot) {
    buf.rect(x - 1, y - 1, 3, 3, A);
    return;
  }
  buf.rect(x - 2, y - 2, 5, 5, G);
  buf.rect(x - 1, y - 1, 3, 3, I);
  const ring: [number, number][] = [[0, -3], [2, -2], [3, 0], [2, 2], [0, 3], [-2, 2], [-3, 0], [-2, -2]];
  const n = Math.round(Math.max(0, Math.min(1, lights)) * ring.length);
  for (let i = 0; i < ring.length; i++) buf.set(x + ring[i][0], y + ring[i][1], i < Math.max(1, n) ? A : G);
}

// ---------------------------------------------------------------- moon surface (board 3)
export interface MoonPicture {
  horizon: number;
  rovers: Rect | null;
  earth: EarthPlace;
}

function hash(i: number, k: number): number {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** surface, craters, mass driver, plants, rovers, Earth. Everything of board 3 except the star field */
export function paintMoon(buf: PixBuf, f: Field, v: SceneView, t: number, reduced: boolean, ghostOn: boolean): MoonPicture {
  const clip: Rect = { x: f.x, y: f.y, w: f.w, h: f.h };
  const s = short(f);
  const hy = fy(f, 0.66);
  const x0 = Math.max(0, Math.floor(f.x)), x1 = Math.min(buf.w, Math.ceil(f.x + f.w));
  const yb = Math.min(buf.h, Math.ceil(f.y + f.h));
  const cxm = fx(f, 0.5);
  const curve = (x: number) => hy + ((x - cxm) / Math.max(1, f.w)) ** 2 * f.h * 0.1;
  // surface
  for (let x = x0; x < x1; x++) {
    const top = Math.round(curve(x));
    for (let y = Math.max(0, top); y < yb; y++) {
      const depth = (y - top) / Math.max(1, yb - top); // 0 at horizon, 1 at the bottom
      const d = y === top ? 1 : 0.2 - 0.14 * depth;
      buf.data[y * buf.w + x] = d > bayer(x, y) ? I : G;
    }
  }
  // craters (flattened ellipses, lit rim far side, dark inside)
  const NC = 9;
  for (let i = 0; i < NC; i++) {
    const ax = hash(i, 1), ay = hash(i, 2);
    const cx = f.x + ax * f.w;
    const depth = 0.1 + ay * 0.85;
    const cy = curve(cx) + depth * (yb - curve(cx));
    const rw = (0.025 + hash(i, 3) * 0.06) * s * (0.4 + depth);
    const rh = rw * (0.22 + 0.3 * depth);
    for (let y = Math.floor(cy - rh - 1); y <= cy + rh + 1; y++)
      for (let x = Math.floor(cx - rw - 1); x <= cx + rw + 1; x++) {
        const e = ((x + 0.5 - cx) / rw) ** 2 + ((y + 0.5 - cy) / rh) ** 2;
        if (e > 1 || y < curve(x) + 1) continue;
        const edge = e > 0.62;
        if (edge) buf.set(x, y, y > cy ? I : G);
        else buf.set(x, y, (y < cy && 0.5 > bayer(x, y)) ? I : G);
      }
  }
  // Earth in the sky
  const earth = earthPlace3(f);
  if (!(v.creditsT != null)) drawEarth(buf, earth, v, t, clip);
  // mass driver on the horizon (rail ramp, coils, packets)
  if (v.drivers > 0) {
    const n = Math.min(3, Math.ceil(v.drivers / 3));
    for (let k = 0; k < n; k++) {
      const sc = 1 - k * 0.3;
      const ax = fx(f, 0.56 - k * 0.12), ay = curve(ax) + 1 - k;
      const bx = ax + 0.36 * f.w * sc, by = ay - 0.11 * f.h * sc;
      buf.line(ax, ay, bx, by, I);
      buf.line(ax, ay + 1, bx, by + 1, I);
      const coils = Math.floor(Math.hypot(bx - ax, by - ay) / 4);
      for (let c = 1; c < coils; c++) {
        const q = c / coils;
        const px = ax + (bx - ax) * q, py = ay + (by - ay) * q;
        buf.set(px, py - 1, I);
        buf.set(px, py + 2, I);
      }
      // support legs
      for (let c = 1; c <= 3; c++) {
        const q = c / 4;
        const px = ax + (bx - ax) * q, py = ay + (by - ay) * q;
        buf.line(px, py + 2, px, curve(px), I);
      }
      // packets: leave the ramp end and climb
      const rate = Math.min(3, 0.35 + Math.log10(1 + Math.max(0, v.massRate)) * 0.9);
      const np = Math.max(1, Math.min(4, Math.round(rate)));
      for (let p = 0; p < np; p++) {
        const q = reduced ? (p + 0.5) / np : (t * 0.45 + p / np + k * 0.31) % 1;
        const dx = bx - ax, dy = by - ay;
        const L = Math.hypot(dx, dy);
        const ux = dx / L, uy = dy / L;
        const dist = q * f.h * 0.9;
        const px = bx + ux * dist, py = by + uy * dist - q * q * f.h * 0.25;
        if (py > f.y) buf.rect(px, py, 2, 2, I);
      }
    }
  }
  // lunar plants: domes near the horizon on the left
  const nPlants = Math.min(6, Math.ceil(Math.max(0, v.plants) / 2));
  for (let i = 0; i < nPlants; i++) {
    const cx = fx(f, 0.06 + i * 0.075 + hash(i, 9) * 0.02);
    const base = Math.round(curve(cx)) + 3 + (i % 2) * 2;
    const r = Math.max(3, 0.028 * s);
    for (let y = Math.floor(base - r); y <= base; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - base);
        if (d > r) continue;
        buf.set(x, y, d > r - 1 || y === base ? I : (x + y) % 3 === 0 ? I : G);
      }
    buf.set(cx, base - r - 1, I);
    buf.set(cx, base - r - 2, I);
  }
  // rovers (count from the view, the six nearest drawn large)
  const nr = Math.min(40, Math.max(0, Math.floor(v.rovers)));
  let rb: Rect | null = null;
  const order: number[] = [];
  for (let i = 0; i < nr; i++) order.push(i);
  // far ones first
  const depthOf = (i: number) => (i < 6 ? 0.45 + 0.5 * hash(i, 4) : 0.05 + 0.5 * hash(i, 4));
  order.sort((a, b) => depthOf(a) - depthOf(b));
  for (const i of order) {
    const depth = depthOf(i);
    const big = i < 6;
    const sc = big ? Math.max(1, s / 150) : 1;
    const w = Math.round((big ? 14 : 6 + depth * 6) * sc), h = Math.round((big ? 9 : 4 + depth * 3) * sc);
    const dir = hash(i, 5) < 0.5 ? -1 : 1;
    const speed = (0.6 + hash(i, 6)) * (big ? 1.5 : 0.8) * sc;
    const span = f.w + w * 2;
    const tt = reduced ? 0 : Math.floor(t * 6) / 6;
    let x = f.x - w + ((((hash(i, 7) * span + dir * speed * tt) % span) + span) % span);
    x = Math.round(x);
    const gy = curve(x + w / 2) + 3 + depth * (yb - curve(x + w / 2) - h - 4);
    const y = Math.round(gy);
    drawRover(buf, x, y, w, h, dir, Math.floor(tt * 4 + i) % 2, clip);
    if (big) rb = rb ? union(rb, { x, y, w, h }) : { x, y, w, h };
  }
  if (ghostOn && v.ghost) paintGhost(buf, v.ghost, ghostRect(f, v.ghost, 0.8, 0.16), v.ghostFill ?? 0, t);
  return { horizon: hy, rovers: rb, earth };
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function drawRover(buf: PixBuf, x: number, y: number, w: number, h: number, dir: number, frame: number, clip: Rect): void {
  if (x + w < clip.x || x > clip.x + clip.w) return;
  const bodyH = Math.max(2, Math.round(h * 0.45));
  const by = y + Math.round(h * 0.25);
  // solar panel on top (raster), body box, wheels
  buf.rect(x, by, w, bodyH, G);
  buf.frame(x, by, w, bodyH, I);
  if (bodyH > 3) buf.dither(x + 1, by + 1, w - 2, bodyH - 2, 0.5, I);
  const pw = Math.round(w * 0.7);
  const px = dir > 0 ? x : x + w - pw;
  buf.line(px, y, px + pw - 1, y, I);
  buf.line(px + Math.floor(pw / 2), y, px + Math.floor(pw / 2), by, I);
  // mast with antenna at the front
  const mx = dir > 0 ? x + w - 2 : x + 1;
  buf.line(mx, by, mx, Math.max(clip.y, y - Math.round(h * 0.3)), I);
  const wy = by + bodyH;
  const wr = Math.max(1, Math.round(h * 0.18));
  const nW = 3;
  for (let k = 0; k < nW; k++) {
    const wx = x + Math.round(((k + 0.5) / nW) * w) - wr;
    buf.rect(wx, wy, wr * 2, wr * 2, I);
    if (wr >= 2) buf.set(wx + (frame ? 0 : wr * 2 - 1), wy + (frame ? 0 : wr * 2 - 1), G);
  }
}

// ---------------------------------------------------------------- fallback-only drawings
/** sparse 1 px stars in the field */
export function paintStars(buf: PixBuf, f: Rect, seed: number): void {
  const n = Math.floor((f.w * f.h) / 90);
  for (let i = 0; i < n; i++) {
    const x = f.x + hash(i, seed) * f.w, y = f.y + hash(i, seed + 7) * f.h;
    if (buf.get(x, y) === T) buf.set(x, y, I);
  }
}

/** 2D satellite: body, two panels (grid, filled cells), wings stacked; returns its rect */
export function paintSat2D(buf: PixBuf, cx: number, cy: number, spanPx: number, fold: number, cells: number, wings: number): Rect {
  const scale = spanPx / (2 * (0.42 + 1.2 * fold));
  const bw = Math.round(0.5 * scale), bh = Math.round(0.62 * scale);
  const pw = Math.max(3, Math.round(1.2 * fold * scale)), ph = Math.max(4, Math.round(0.72 * scale));
  const arm = Math.round(0.42 * scale);
  const pairs = 1 + Math.min(4, Math.max(0, Math.floor(wings)));
  const ys = [0, -0.88, 0.88, -1.76, 1.76].slice(0, pairs).map((y) => Math.round(cy + y * scale));
  for (let p = 0; p < pairs; p++) {
    const y = ys[p];
    if (p > 0) buf.line(cx, cy, cx, y, I);
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? Math.round(cx - arm - pw) : Math.round(cx + arm);
      buf.line(cx + side * Math.round(bw / 2), y, side < 0 ? x0 + pw : x0, y, I);
      buf.rect(x0, y - Math.floor(ph / 2), pw, ph, G);
      const cols = 6, rows = 5;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const order = p === 0 ? (c * rows + [3, 1, 0, 2, 4][r]) * 2 + (side > 0 ? 1 : 0) : -1;
          const filled = p > 0 || order < cells;
          const cxp = side < 0 ? x0 + pw - ((c + 1) * pw) / cols : x0 + (c * pw) / cols;
          const cyp = y - ph / 2 + (r * ph) / rows;
          buf.dither(cxp, cyp, pw / cols, ph / rows, filled ? 1 : 0.3, I);
        }
      buf.frame(x0, y - Math.floor(ph / 2), pw, ph, I);
      for (let c = 1; c < 6; c++) buf.line(x0 + Math.round((c * pw) / 6), y - Math.floor(ph / 2), x0 + Math.round((c * pw) / 6), y + Math.ceil(ph / 2) - 1, I);
    }
  }
  const bx = Math.round(cx - bw / 2), by = Math.round(cy - bh / 2);
  buf.rect(bx, by, bw, bh, G);
  buf.dither(bx, by, bw, bh, 0.55, I);
  buf.frame(bx, by, bw, bh, I);
  buf.line(cx + bw * 0.2, by, cx + bw * 0.2, by - bh * 0.4, I);
  const top = Math.min(...ys) - ph / 2, bot = Math.max(...ys) + ph / 2;
  const half = arm + pw;
  return { x: Math.round(cx - half), y: Math.round(Math.min(top, by)), w: Math.round(half * 2), h: Math.round(Math.max(bot, by + bh) - Math.min(top, by)) };
}

/** 2D station: cross of rectangles, modules along the arms */
export function paintStation2D(buf: PixBuf, cx: number, cy: number, widthPx: number, modules: number, mirrors: number): Rect {
  const u = widthPx / 12;
  const n = Math.min(30, Math.max(0, Math.floor(modules)));
  const box = (x: number, y: number, w: number, h: number) => {
    buf.rect(x, y, w, h, G);
    buf.dither(x, y, w, h, 0.7, I);
    buf.frame(x, y, w, h, I);
  };
  // panels top and bottom
  buf.line(cx, cy - 4 * u, cx, cy + 4 * u, I);
  for (const s of [-1, 1]) {
    const y = cy + s * 3.2 * u;
    buf.rect(cx - 1.6 * u, y - 0.6 * u, 3.2 * u, 1.2 * u, G);
    buf.dither(cx - 1.6 * u, y - 0.6 * u, 3.2 * u, 1.2 * u, 0.45, I);
    buf.frame(cx - 1.6 * u, y - 0.6 * u, 3.2 * u, 1.2 * u, I);
  }
  box(cx - u, cy - 0.6 * u, 2 * u, 1.2 * u);
  for (let i = 0; i < n; i++) {
    const j = Math.floor(i / 2) + 1, s = i % 2 ? -1 : 1;
    if (j > 5) {
      const k = j - 5;
      box(cx + s * (0.6 + k) * u - 0.4 * u, cy + (s > 0 ? 0.8 : -2) * u, 0.8 * u, 1.2 * u);
      continue;
    }
    box(cx + s * (1 + (j - 1) * 0.9) * u - (s < 0 ? 0.9 * u : 0), cy - 0.45 * u, 0.9 * u, 0.9 * u);
  }
  const nm = Math.min(12, Math.max(0, Math.floor(mirrors)));
  for (let i = 0; i < nm; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = (4.6 + (i % 2)) * u;
    buf.rect(cx + Math.cos(a) * r - 0.5 * u, cy + Math.sin(a) * r * 0.6 - 0.5 * u, u, u, I);
  }
  return { x: Math.round(cx - 6 * u), y: Math.round(cy - 4.2 * u), w: Math.round(12 * u), h: Math.round(8.4 * u) };
}

export { lightCount };
