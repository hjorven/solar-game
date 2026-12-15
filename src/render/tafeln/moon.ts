// Board 3: on the Moon (plan 3.5). Surface with the horizon at 0.66 of the field, rovers in front
// (the nearest at least 12 x 8 board px), mass driver ramp on the horizon with packets, lunar plants
// as domes, Earth top left (18 % of the short side) with lights and contour. The surface is drawn in
// the 2D layer (same painter as the fallback), the star field stays 3D.
import type { Globals } from "../shaders/materials.ts";
import { Board, probePixel, starField, type FrameCtx } from "./common.ts";
import { paintBrackets, paintMoon } from "../paint/boards.ts";
import type { Rect } from "../paint/pixbuf.ts";

export class MoonBoard extends Board {
  readonly phase = 3 as const;
  private rovers: Rect | null = null;
  private horizon = 0;

  constructor(g: Globals) {
    super(g);
    this.fit = 2.4;
    this.pitch = 0.05;
    this.yaw = 0.05;
    this.scene.add(starField(g, 400, 5200, 3));
  }

  update(_ctx: FrameCtx): void {
    this.scene.updateMatrixWorld(true);
  }

  override focusPx(ctx: FrameCtx): Rect | null {
    if (this.rovers) return this.rovers;
    const f = ctx.field;
    return { x: f.x + f.w * 0.1, y: this.horizon, w: f.w * 0.8, h: f.y + f.h - this.horizon };
  }

  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const f = ctx.field;
    const t = ctx.t;
    const bg = this.bg, fg = this.fg;
    const fresh = bg.size(ctx.res.x, ctx.res.y);
    fg.size(ctx.res.x, ctx.res.y);
    const tick = v.reducedMotion ? 0 : Math.floor(t * 6);
    const key = [f.x, f.y, f.w, f.h, f.sw, f.sh, Math.round((v.earthLights ?? 0.3) * 400), v.ghost, Math.round((v.ghostFill ?? 0) * 40), v.rovers, v.drivers, v.plants, Math.round(Math.log10(1 + v.massRate) * 4), tick].join(",");
    if (fresh || key !== bg.key) {
      bg.key = key;
      bg.buf.clear();
      const pic = paintMoon(bg.buf, f, v, t, v.reducedMotion, true);
      this.rovers = pic.rovers;
      this.horizon = pic.horizon;
      ctx.stats.earth = { cx: pic.earth.cx, cy: pic.earth.cy, r: pic.earth.R };
      probePixel(bg);
      bg.commit();
    }
    const hl = v.highlight ?? null;
    if (hl || fg.key !== "off") {
      fg.key = hl ? "on" : "off";
      fg.buf.clear();
      if (hl === "panel") {
        const r = this.focusPx(ctx);
        if (r) paintBrackets(fg.buf, r, t, v.reducedMotion);
      }
      fg.commit();
    }
  }
}
