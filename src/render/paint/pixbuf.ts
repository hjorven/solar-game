// 1-bit pixel buffer in board pixels, origin top left (y down). Values: 0 = transparent,
// 1 = ground, 2 = ink, 3 = accent. Used for the 2D parts of the boards (Earth, sun rim, outlines,
// brackets, rovers) in WebGL (uploaded as a texture) and for the whole fallback picture.
export const T = 0, G = 1, I = 2, A = 3;

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Bayer 4x4 threshold in (0,1) */
export function bayer(x: number, y: number): number {
  return (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class PixBuf {
  w = 1;
  h = 1;
  data = new Uint8Array(1);
  resize(w: number, h: number): void {
    w = Math.max(1, Math.floor(w));
    h = Math.max(1, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h);
  }
  clear(v = T): void {
    this.data.fill(v);
  }
  set(x: number, y: number, v: number): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = v;
  }
  get(x: number, y: number): number {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return T;
    return this.data[y * this.w + x];
  }
  rect(x: number, y: number, w: number, h: number, v: number): void {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w)), y1 = Math.min(this.h, Math.floor(y + h));
    for (let yy = y0; yy < y1; yy++) this.data.fill(v, yy * this.w + x0, yy * this.w + Math.max(x0, x1));
  }
  /** rectangle filled with a Bayer raster of density d (other pixels set to `bg` unless T) */
  dither(x: number, y: number, w: number, h: number, d: number, v: number, bg = T): void {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w)), y1 = Math.min(this.h, Math.floor(y + h));
    for (let yy = y0; yy < y1; yy++)
      for (let xx = x0; xx < x1; xx++) {
        if (d > bayer(xx, yy)) this.data[yy * this.w + xx] = v;
        else if (bg !== T) this.data[yy * this.w + xx] = bg;
      }
  }
  frame(x: number, y: number, w: number, h: number, v: number, dash = 0, phase = 0): void {
    x = Math.floor(x);
    y = Math.floor(y);
    w = Math.floor(w);
    h = Math.floor(h);
    this.line(x, y, x + w - 1, y, v, dash, phase);
    this.line(x + w - 1, y, x + w - 1, y + h - 1, v, dash, phase);
    this.line(x + w - 1, y + h - 1, x, y + h - 1, v, dash, phase);
    this.line(x, y + h - 1, x, y, v, dash, phase);
  }
  /** Bresenham line; dash > 0: on for dash px, off for dash px, shifted by phase */
  line(x0: number, y0: number, x1: number, y1: number, v: number, dash = 0, phase = 0): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let i = 0;
    const n = dx - dy + 1;
    if (n > 4000) return;
    for (;;) {
      if (dash <= 0 || Math.floor((i + phase) / dash) % 2 === 0) this.set(x0, y0, v);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
      i++;
    }
  }
  /** filled disc (centre may be fractional), optional 1 px outline */
  disc(cx: number, cy: number, r: number, v: number, outline = -1): void {
    const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(this.h - 1, Math.ceil(cy + r + 1));
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(this.w - 1, Math.ceil(cx + r + 1));
    const r2 = r * r, ri2 = (r - 1) * (r - 1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        this.data[y * this.w + x] = outline >= 0 && d2 > ri2 ? outline : v;
      }
  }
  /** circle outline, dashed when dash > 0 */
  circle(cx: number, cy: number, r: number, v: number, dash = 0): void {
    const n = Math.max(8, Math.ceil(r * 7));
    let lx = NaN, ly = NaN, k = 0;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.floor(cx + Math.cos(a) * r), y = Math.floor(cy + Math.sin(a) * r);
      if (x === lx && y === ly) continue;
      lx = x;
      ly = y;
      if (dash <= 0 || Math.floor(k / dash) % 2 === 0) this.set(x, y, v);
      k++;
    }
  }
  /** four corner brackets of `len` px around r (outside by gap) */
  brackets(r: Rect, len: number, v: number, gap = 2): void {
    const x0 = Math.floor(r.x - gap), y0 = Math.floor(r.y - gap);
    const x1 = Math.ceil(r.x + r.w + gap), y1 = Math.ceil(r.y + r.h + gap);
    const L = Math.min(len, Math.max(2, Math.floor((x1 - x0) / 2)), Math.max(2, Math.floor((y1 - y0) / 2)));
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      for (let k = 0; k < L; k++) {
        for (let t = 0; t < 2; t++) {
          this.set(cx + k * sx, cy + t * sy, v);
          this.set(cx + t * sx, cy + k * sy, v);
        }
      }
    }
  }
  /** count values inside a disc, clipped to rect */
  count(cx: number, cy: number, r: number, clip: Rect): { all: number; ink: number; accent: number } {
    let all = 0, ink = 0, accent = 0;
    const y0 = Math.max(Math.floor(clip.y), Math.floor(cy - r)), y1 = Math.min(Math.ceil(clip.y + clip.h), Math.ceil(cy + r), this.h);
    const x0 = Math.max(Math.floor(clip.x), Math.floor(cx - r)), x1 = Math.min(Math.ceil(clip.x + clip.w), Math.ceil(cx + r), this.w);
    for (let y = Math.max(0, y0); y < y1; y++)
      for (let x = Math.max(0, x0); x < x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > r * r) continue;
        all++;
        const v = this.data[y * this.w + x];
        if (v === I) ink++;
        else if (v === A) accent++;
      }
    return { all, ink, accent };
  }
}
