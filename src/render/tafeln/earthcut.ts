// Cut to Earth (SceneEvent showEarth, plan 2.5): the whole globe in the middle of the field with the
// current lights, star field behind. Shown for a fixed time, then the scene returns to its board.
import type { Globals } from "../shaders/materials.ts";
import { Board, probePixel, starField, type FrameCtx } from "./common.ts";
import { drawEarth, earthPlaceCut } from "../paint/boards.ts";
import type { Rect } from "../paint/pixbuf.ts";

export class EarthCutBoard extends Board {
  readonly phase = 1 as const;
  private rect: Rect | null = null;
  constructor(g: Globals) {
    super(g);
    this.scene.add(starField(g, 400, 5200, 9));
  }
  update(_ctx: FrameCtx): void {
    this.scene.updateMatrixWorld(true);
  }
  override focusPx(): Rect | null {
    return this.rect;
  }
  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const f = ctx.field;
    const fresh = this.bg.size(ctx.res.x, ctx.res.y);
    this.fg.size(ctx.res.x, ctx.res.y);
    const e = earthPlaceCut(f);
    const key = [f.x, f.y, f.w, f.h, Math.round((v.earthLights ?? 0.3) * 400), v.reducedMotion ? 0 : Math.floor(ctx.t)].join(",");
    if (fresh || key !== this.bg.key) {
      this.bg.key = key;
      this.bg.buf.clear();
      drawEarth(this.bg.buf, e, v, ctx.t, { x: f.x, y: f.y, w: f.w, h: f.h });
      probePixel(this.bg);
      this.bg.commit();
    }
    this.rect = { x: e.cx - e.R, y: e.cy - e.R, w: 2 * e.R, h: 2 * e.R };
    ctx.stats.earth = { cx: e.cx, cy: e.cy, r: e.R };
  }
}
