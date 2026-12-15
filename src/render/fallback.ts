// Fallback picture (plan 5.1, 5.2): Canvas 2D, 1-bit, the same framing as the WebGL boards. Used
// without WebGL 2, after a shader error, while the context is lost, on timeout and with ?gl=0.
// Taps call onTap (the first one unfolds the panel), the flare has a hit area of 32 CSS px.
import type { Insets, Phase, SceneCallbacks, SceneView, ScreenRect } from "./types.ts";
import { A, G, I, PixBuf, bayer, type Rect } from "./paint/pixbuf.ts";
import {
  drawEarth,
  earthPlace1,
  earthPlace2,
  earthPlaceCut,
  ghostRect,
  paintBrackets,
  paintEarthMarker,
  paintGhost,
  paintMoon,
  paintSat2D,
  paintStars,
  paintStation2D,
  paintSun,
  portrait,
  short,
  sunPlace1,
  type Field,
} from "./paint/boards.ts";

const PIX = 2; // CSS px per fallback pixel

export interface FallbackPicture {
  /** main object in fallback px */
  focus: Rect | null;
  /** flare arc bounds in fallback px */
  flare: Rect | null;
  /** Earth disc in fallback px */
  earth: { cx: number; cy: number; r: number } | null;
}

function fieldOf(w: number, h: number, ins: Insets, sizeIns: Insets = ins): Field {
  const x = Math.round(ins.left / PIX), y = Math.round(ins.top / PIX);
  const fw = Math.max(8, w - x - Math.round(ins.right / PIX)), fh = Math.max(8, h - y - Math.round(ins.bottom / PIX));
  const sw = Math.max(8, w - Math.round((sizeIns.left + sizeIns.right) / PIX)), sh = Math.max(8, h - Math.round((sizeIns.top + sizeIns.bottom) / PIX));
  return { x, y, w: fw, h: fh, sw, sh };
}

function arcPoints(cx: number, cy: number, r: number, a0: number, span: number, hgt: number, out: (x: number, y: number) => void): void {
  const n = Math.max(12, Math.ceil(r * span * 4));
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const a = a0 + s * span;
    const rr = r * (1 + Math.sin(s * Math.PI) * hgt);
    out(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
}

/** paint the fallback picture of `phase` into buf (fallback px, top-left origin) */
export function paintFallback(buf: PixBuf, view: SceneView, phase: Phase, ins: Insets, t: number, sizeIns?: Insets): FallbackPicture {
  const w = buf.w, h = buf.h;
  buf.clear(G);
  const f = fieldOf(w, h, ins, sizeIns);
  // right and bottom to the edge, as on the WebGL boards (opaque scale and dock cover it when shown)
  const clip: Rect = { x: f.x, y: f.y, w: Math.max(f.w, w - f.x), h: Math.max(f.h, h - f.y) };
  const s = short(f);
  const pic: FallbackPicture = { focus: null, flare: null, earth: null };
  const v = view;
  const lights = v.earthLights ?? 0.3;
  let sunAt: { cx: number; cy: number; r: number } | null = null;
  const credits = v.creditsT != null;
  paintStars(buf, { x: 0, y: 0, w, h }, phase * 3 + 1);
  if (credits) {
    const k = Math.max(0, Math.min(1, (v.creditsT ?? 0) / 20));
    const e = earthPlaceCut(f, 0.04 + 0.32 * k * k);
    drawEarth(buf, e, { ...v, earthLights: 1 }, t, clip);
    pic.earth = { cx: e.cx, cy: e.cy, r: e.R };
    pic.focus = { x: e.cx - e.R, y: e.cy - e.R, w: 2 * e.R, h: 2 * e.R };
    return pic;
  }
  if (phase === 1) {
    const sun = sunPlace1(f);
    sunAt = sun;
    paintSun(buf, sun.cx, sun.cy, sun.r, clip, 0, true);
    const e = earthPlace1(f);
    const st = drawEarth(buf, e, v, t, clip, { bright: v.beam ?? false });
    pic.earth = { cx: e.cx, cy: e.cy, r: e.R };
    if (v.ghost) paintGhost(buf, v.ghost, ghostRect(f, v.ghost, 0.75, 0.2), v.ghostFill ?? 0, t);
    const open = v.panelOpen ?? true;
    const fold = open ? 1 : 0.1;
    const span = (open ? (portrait(f) ? 0.55 : 0.35) : portrait(f) ? 0.5 : 0.45) * s;
    const cx = f.x + 0.45 * f.w, cy = f.y + 0.4 * f.h;
    // keep the wings above Earth
    const wings = Math.min(4, Math.max(0, Math.floor(v.wings)));
    const scale = span / (2 * (0.42 + 1.2 * fold));
    const hMax = 0.44 * f.sh;
    const spanFit = wings >= 3 ? Math.min(span, (span * hMax) / (4.24 * scale)) : wings >= 1 ? Math.min(span, (span * hMax) / (2.48 * scale)) : span;
    const r = paintSat2D(buf, Math.round(cx), Math.round(cy), spanFit, fold, v.cells, v.wings);
    pic.focus = r;
    if ((v.beam ?? false) && st.kiruna) buf.line(cx, r.y + r.h * 0.6, st.kiruna.x, st.kiruna.y - 1, I, v.boostLeft > 0 ? 0 : 3, 0);
  } else if (phase === 2) {
    const e = earthPlace2(f);
    drawEarth(buf, e, v, t, clip);
    pic.earth = { cx: e.cx, cy: e.cy, r: e.R };
    const wpx = (portrait(f) ? 0.6 : 0.4) * s;
    pic.focus = paintStation2D(buf, Math.round(f.x + 0.45 * f.w), Math.round(f.y + 0.42 * f.h), wpx, v.modules, v.mirrors);
    if (v.ghost) paintGhost(buf, v.ghost, ghostRect(f, v.ghost, 0.82, 0.15), v.ghostFill ?? 0, t);
  } else if (phase === 3) {
    const m = paintMoon(buf, f, v, t, true, true);
    pic.earth = { cx: m.earth.cx, cy: m.earth.cy, r: m.earth.R };
    pic.focus = m.rovers ?? { x: f.x, y: m.horizon, w: f.w, h: f.y + f.h - m.horizon };
  } else if (phase === 4) {
    const cx = f.x + 0.5 * f.w, cy = f.y + 0.45 * f.h;
    const R = 0.42 * s;
    // sun small in the middle, planet orbit dotted, belt as a cloud of points, station cross
    buf.disc(cx, cy, Math.max(2, 0.05 * s), A);
    sunAt = { cx, cy, r: Math.max(2, 0.05 * s) };
    for (let i = 0; i < 900; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rr = R * (0.85 + 0.3 * bayer(i, i >> 2));
      if (i % 3 === 0) buf.set(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.45, I);
    }
    const nf = Math.min(40, Math.max(0, Math.floor(v.foundries)));
    for (let i = 0; i < nf; i++) {
      const a = i * 2.39996;
      const x = cx + Math.cos(a) * R * 0.95, y = cy + Math.sin(a) * R * 0.95 * 0.45;
      buf.line(x - 2, y, x + 2, y, I);
      buf.line(x, y - 3, x, y + 1, I);
    }
    for (let i = 0; i < 160; i += 2) buf.set(cx + Math.cos((i / 160) * Math.PI * 2) * R * 0.55, cy + Math.sin((i / 160) * Math.PI * 2) * R * 0.55 * 0.45, I);
    const ea = 2.2 + t * 0.002;
    const ex = cx + Math.cos(ea) * R * 0.55, ey = cy + Math.sin(ea) * R * 0.55 * 0.45;
    paintEarthMarker(buf, ex, ey, lights);
    pic.earth = { cx: ex, cy: ey, r: 2.5 };
    // station in the middle of the belt (a cross)
    const sx = cx + R * 0.95, sy = cy;
    buf.rect(sx - 4, sy - 1, 9, 3, I);
    buf.rect(sx - 1, sy - 4, 3, 9, I);
    pic.focus = { x: cx - R, y: cy - R * 0.5, w: 2 * R, h: R };
    if (v.ghost) paintGhost(buf, v.ghost, ghostRect(f, v.ghost, 0.86, 0.5), v.ghostFill ?? 0, t);
  } else {
    const cx = f.x + 0.5 * f.w, cy = f.y + 0.48 * f.h;
    const rs = 0.11 * s;
    sunAt = { cx, cy, r: rs };
    const ea = 2.35;
    const er = 0.46 * s;
    const ex = cx + Math.cos(ea) * er, ey = cy + Math.sin(ea) * er * 0.4 + 0.12 * s;
    if (v.done) {
      buf.disc(cx, cy, rs, G, I);
    } else {
      for (let y = Math.floor(cy - rs); y <= cy + rs; y++)
        for (let x = Math.floor(cx - rs); x <= cx + rs; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rs;
          if (d <= 1 && (v.finalAct ? 0.35 : 0.8) > bayer(x, y)) buf.set(x, y, A);
        }
    }
    const closed = Math.min(12, Math.max(0, v.swarm.closed));
    for (let k = 0; k < 11; k++) {
      const rr = rs * 1.5 + (k / 11) * (0.42 * s - rs * 1.5);
      const tilt = 0.25 + (v.swarm.tilts[k] ?? 0.3) * 0.4;
      const part = k < closed ? 1 : k === closed ? Math.max(0, Math.min(1, v.swarm.fill)) : 0;
      if (part <= 0) continue;
      const n = Math.ceil(rr * 6);
      for (let i = 0; i < n * part; i += 2) {
        const a = (i / n) * Math.PI * 2;
        buf.set(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * tilt, I);
      }
    }
    if (v.finalAct && !v.done) {
      const rr = rs * 1.25;
      const gx = ex - cx, gy = ey - cy, gl = Math.hypot(gx, gy) || 1;
      const cov = Math.max(0, Math.min(1, v.swarm.coverage));
      for (let y = Math.floor(cy - rr); y <= cy + rr; y++)
        for (let x = Math.floor(cx - rr); x <= cx + rr; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
          if (d > rr) continue;
          if ((dx * gx + dy * gy) / (d * gl + 1e-6) > Math.cos(0.5) && d > rr * 0.2) continue;
          if (cov * 0.7 > bayer(x + 2, y + 1) || d > rr - 1) buf.set(x, y, I);
        }
    }
    paintEarthMarker(buf, ex, ey, lights, v.done);
    pic.earth = { cx: ex, cy: ey, r: 2.5 };
    pic.focus = { x: cx - 0.42 * s, y: cy - 0.25 * s, w: 0.84 * s, h: 0.5 * s };
  }
  // flare arc (accent) and its hit area
  if (v.flareLeft > 0) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const put = (x: number, y: number) => {
      buf.set(x, y, A);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    };
    if (sunAt) {
      const a0 = Math.atan2(f.y + f.h / 2 - sunAt.cy, f.x + f.w / 2 - sunAt.cx) - 0.5;
      arcPoints(sunAt.cx, sunAt.cy, Math.max(sunAt.r, 0.05 * s), a0, 1, 0.6, put);
    } else {
      const r = 0.32 * s;
      arcPoints(f.x + f.w + r * 0.35, f.y - r * 0.35, r, Math.PI - 1.35, 1.15, 0.45, put);
    }
    if (x1 >= x0) pic.flare = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  const hl = v.highlight ?? null;
  if (hl === "panel" && pic.focus) paintBrackets(buf, pic.focus, t, true);
  if (hl === "flare" && pic.flare) paintBrackets(buf, pic.flare, t, true);
  if (hl === "ghost" && v.ghost) {
    const ax = phase === 1 ? 0.75 : phase === 2 ? 0.82 : phase === 3 ? 0.8 : 0.86;
    const ay = phase === 1 ? 0.2 : phase === 2 ? 0.15 : phase === 3 ? 0.16 : 0.5;
    paintBrackets(buf, ghostRect(f, v.ghost, ax, ay), t, true);
  }
  return pic;
}

function hexRgb(c: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return [128, 128, 128];
  let x = m[1];
  if (x.length === 3) x = x.split("").map((q) => q + q).join("");
  const n = parseInt(x, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Draw the picture into a 2D canvas sized cssW x cssH (one pixel = 2 CSS px). */
export function drawFallback(canvas: HTMLCanvasElement, cssW: number, cssH: number, view: SceneView, insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }, phase: Phase = view.phase, t = 0, buf = new PixBuf(), sizeIns?: Insets): FallbackPicture {
  const w = Math.max(1, Math.floor(cssW / PIX)), h = Math.max(1, Math.floor(cssH / PIX));
  buf.resize(w, h);
  const pic = paintFallback(buf, view, phase, insets, t, sizeIns);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.style.width = w * PIX + "px";
  canvas.style.height = h * PIX + "px";
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  if (!ctx) return pic;
  const img = ctx.createImageData(w, h);
  const pal = [hexRgb(view.palette.bg), hexRgb(view.palette.bg), hexRgb(view.palette.fg), hexRgb(view.palette.accent)];
  const d = img.data, src = buf.data;
  for (let i = 0; i < src.length; i++) {
    const c = pal[src[i]] ?? pal[1];
    d[i * 4] = c[0];
    d[i * 4 + 1] = c[1];
    d[i * 4 + 2] = c[2];
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return pic;
}

const toCss = (r: Rect | null): ScreenRect | null => (r ? { x: r.x * PIX, y: r.y * PIX, w: r.w * PIX, h: r.h * PIX } : null);

/** The fallback canvas inside the scene host: redraws on change (at most 4 times per second), taps. */
export class FallbackView {
  readonly canvas: HTMLCanvasElement;
  private buf = new PixBuf();
  private key = "";
  private lastDraw = -1e9;
  private pic: FallbackPicture = { focus: null, flare: null, earth: null };
  private down: { x: number; y: number } | null = null;
  phase: Phase = 1;
  constructor(private host: HTMLElement, private cb: SceneCallbacks) {
    const c = document.createElement("canvas");
    c.dataset.scene = "fallback";
    c.setAttribute("role", "img");
    const cs = c.style;
    cs.position = "absolute";
    cs.left = "0";
    cs.top = "0";
    cs.display = "none";
    cs.touchAction = "none";
    cs.userSelect = "none";
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onCancel);
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    host.appendChild(c);
    this.canvas = c;
  }
  private onDown = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY };
    this.cb.onInput();
  };
  private onCancel = (): void => {
    this.down = null;
  };
  private onUp = (e: PointerEvent): void => {
    const d = this.down;
    this.down = null;
    this.cb.onInput();
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 6) return;
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const fl = toCss(this.pic.flare);
    if (fl && x > fl.x - 32 && x < fl.x + fl.w + 32 && y > fl.y - 32 && y < fl.y + fl.h + 32) {
      this.cb.onFlareClick();
      return;
    }
    this.cb.onTap();
  };
  show(on: boolean): void {
    this.canvas.style.display = on ? "block" : "none";
    if (on) {
      this.key = "";
      this.lastDraw = -1e9;
    }
  }
  get visible(): boolean {
    return this.canvas.style.display !== "none";
  }
  frame(view: SceneView, insets: Insets, nowMs: number, sizeIns?: Insets): void {
    const r = this.host.getBoundingClientRect();
    const v = view;
    const key = [
      Math.round(r.width), Math.round(r.height), this.phase, v.palette.bg, v.palette.fg, v.palette.accent,
      insets.top, insets.right, insets.bottom, insets.left, sizeIns ? sizeIns.bottom : -1,
      v.cells, v.wings, v.smallsats, v.modules, v.mirrors, v.rovers, v.drivers, v.plants, v.foundries,
      v.swarm.closed, Math.round(v.swarm.fill * 20), Math.round(v.swarm.coverage * 20), v.finalAct, v.done,
      v.flareLeft > 0, v.boostLeft > 0, v.panelOpen ?? true, Math.round((v.earthLights ?? 0.3) * 100), v.beam ?? false,
      v.ghost ?? "", Math.round((v.ghostFill ?? 0) * 20), v.highlight ?? "", v.creditsT == null ? -1 : Math.floor(v.creditsT),
    ].join("|");
    if (key === this.key || nowMs - this.lastDraw < 250) return;
    this.key = key;
    this.lastDraw = nowMs;
    this.pic = drawFallback(this.canvas, r.width, r.height, v, insets, this.phase, nowMs / 1000, this.buf, sizeIns);
  }
  focusRect(): ScreenRect | null {
    return toCss(this.pic.focus);
  }
  flareRect(): ScreenRect | null {
    const f = toCss(this.pic.flare);
    return f ? { x: f.x - 32, y: f.y - 32, w: f.w + 64, h: f.h + 64 } : null;
  }
  earth(): { cx: number; cy: number; r: number } | null {
    const e = this.pic.earth;
    return e ? { cx: e.cx * PIX, cy: e.cy * PIX, r: e.r * PIX } : null;
  }
  inkShare(): number {
    const e = this.pic.earth;
    if (!e) return 0;
    const c = this.buf.count(e.cx, e.cy, e.r, { x: 0, y: 0, w: this.buf.w, h: this.buf.h });
    return c.all ? c.ink / c.all : 0;
  }
  dispose(): void {
    this.canvas.remove();
  }
}
