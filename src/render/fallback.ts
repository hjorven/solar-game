// Still engraving for devices without WebGL 2: a dithered star with one ring, drawn once in 2D.
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function drawFallback(canvas: HTMLCanvasElement, cssW: number, cssH: number, palette: { bg: string; fg: string; accent: string }): void {
  const pix = 2;
  const w = Math.max(1, Math.floor(cssW / pix));
  const h = Math.max(1, Math.floor(cssH / pix));
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = w * pix + "px";
  canvas.style.height = h * pix + "px";
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      const th = (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      let lvl = 0;
      if (d <= 1) lvl = 0.62 * (0.7 + 0.3 * Math.sqrt(1 - d * d));
      else if (d < 2.6) lvl = 0.42 * Math.exp(-(d - 1) * 3.4);
      if (lvl > th) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.fillStyle = palette.fg;
  const n = Math.floor(r * 12);
  for (let k = 0; k < n; k += 2) {
    const a = (k / n) * Math.PI * 2;
    const x = cx + Math.cos(a) * r * 1.8, y = cy + Math.sin(a) * r * 0.45;
    if (Math.sin(a) < 0 && Math.hypot(x - cx, y - cy) < r) continue;
    ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
  }
}
