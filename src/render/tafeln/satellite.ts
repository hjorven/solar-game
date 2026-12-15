// Board 1: satellite (plan 2.2, 2.5, 3.5, 4.5). Big satellite at (0.45 / 0.40) of the field, folded
// until the first tap, unfolding in 3 steps of 80 ms. Earth below (top of the disc at 0.62): day
// crescent, contour, coast, clouds, lights (2D layer). Sun rim top right, outline of the station,
// power beam to Kiruna, corner brackets. Cells fill the main panel pair (60 cells), every Panel Wing
// adds a panel pair on the truss, smallsats (up to 12) drift in the background.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, LineSegments, Mesh, Object3D, Vector3 } from "three";
import { flatMaterial, lineMaterial, type Globals } from "../shaders/materials.ts";
import { Board, boxCorners, probePixel, projectRect, rng, starField, toPx, type Disc, type FrameCtx } from "./common.ts";
import { drawEarth, earthPlace1, ghostRect, paintBrackets, paintGhost, paintSun, portrait, short, sunPlace1 } from "../paint/boards.ts";
import { I, type Rect } from "../paint/pixbuf.ts";

const COLS = 6, ROWS = 5; // cells per panel
const PW = 1.2, PH = 0.72; // panel size
const ARM = 0.42; // x where a panel starts
const MAX_PAIRS = 5; // main pair + 4 wings
const PAIR_Y = [0, 0.88, -0.88, 1.76, -1.76];
const FOLD = [0.1, 0.4, 0.7, 1];
const STEP = 0.08;

export class SatelliteBoard extends Board {
  readonly phase = 1 as const;
  private sat = new Object3D();
  private body: Mesh;
  private panelMat;
  private lineMat;
  private trussMat;
  private sides: Object3D[] = [];
  private smallsats: LineSegments;
  private smallMat;
  private ssGroup = new Object3D();
  private fitSet = false;
  /** fold step 0 (folded) .. 3 (open) and the time of the last step */
  private step = -1;
  private stepAt = 0;
  private wobble = 0;
  private tapAt = -10;
  private k = 0.01; // world units per board px at the target
  private spanW = 1;
  private pairs = 1;
  private sun = { cx: 0, cy: 0, r: 1 };
  private ghost: Rect | null = null;
  private kiruna: { x: number; y: number } | null = null;

  constructor(g: Globals) {
    super(g);
    this.fit = 1.95;
    this.pitch = 0.1;
    this.yaw = 0;
    this.fov = 30;
    this.ax = 0.45;
    this.ay = 0.4;
    this.scene.add(starField(g, 400, 5200, 1));

    // satellite body
    const bodyMat = flatMaterial(g, { level: 0.62, ambient: 0.35 });
    this.body = new Mesh(new BoxGeometry(0.5, 0.62, 0.42), bodyMat);
    this.sat.add(this.body);
    const edges = new LineSegments(boxEdges(0.5, 0.62, 0.42), lineMaterial(g, 1));
    this.sat.add(edges);

    // panels: one geometry per side in hinge coordinates (x 0..PW), folded by scale.x
    this.panelMat = flatMaterial(g, { level: 0.95, ambient: 0.75, cells: true, empty: 0.25, double: true });
    this.trussMat = lineMaterial(g, 1, true);
    this.lineMat = lineMaterial(g, 1, true);
    for (const side of [-1, 1]) {
      const { faces, lines } = buildPanels(side);
      const grp = new Object3D();
      grp.position.x = side * ARM;
      grp.add(new Mesh(faces, this.panelMat), new LineSegments(lines, this.lineMat));
      this.sides.push(grp);
      this.sat.add(grp);
    }
    this.sat.add(new LineSegments(buildTruss(), this.trussMat));

    // antenna and dish
    const ant = new BufferGeometry();
    ant.setAttribute("position", new Float32BufferAttribute([0.1, 0.31, 0.05, 0.1, 0.62, 0.05, 0.0, 0.62, 0.05, 0.2, 0.62, 0.05, -0.12, -0.31, 0.1, -0.12, -0.45, 0.1], 3));
    this.sat.add(new LineSegments(ant, lineMaterial(g, 1)));
    this.scene.add(this.sat);

    // smallsats: tiny crosses in the background
    const r = rng(12);
    const sp: number[] = [], si: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + r() * 0.3;
      const rad = 2.4 + r() * 1.2;
      const c = new Vector3(Math.cos(a) * rad, 0.4 + (r() - 0.3) * 1.6, Math.sin(a) * rad - 2.5);
      const s = 0.09;
      const seg = [
        [-s * 2, 0, 0], [-s * 0.6, 0, 0], [s * 0.6, 0, 0], [s * 2, 0, 0], // wings
        [-s * 0.5, -s * 0.5, 0], [s * 0.5, -s * 0.5, 0], [s * 0.5, -s * 0.5, 0], [s * 0.5, s * 0.5, 0],
        [s * 0.5, s * 0.5, 0], [-s * 0.5, s * 0.5, 0], [-s * 0.5, s * 0.5, 0], [-s * 0.5, -s * 0.5, 0],
        [-s * 2, -s * 0.5, 0], [-s * 2, s * 0.5, 0], [s * 2, -s * 0.5, 0], [s * 2, s * 0.5, 0],
      ];
      for (const v of seg) {
        sp.push(c.x + v[0], c.y + v[1], c.z + v[2]);
        si.push(i);
      }
    }
    const sg = new BufferGeometry();
    sg.setAttribute("position", new Float32BufferAttribute(sp, 3));
    sg.setAttribute("aI", new Float32BufferAttribute(si, 1));
    this.smallMat = lineMaterial(g, 1, true);
    this.smallsats = new LineSegments(sg, this.smallMat);
    this.ssGroup.add(this.smallsats);
    this.scene.add(this.ssGroup);

    this.addFlash(["cell", "coating"], [this.panelMat]);
    this.addFlash(["wing"], [this.panelMat]);
    this.addFlash(["smallsat"], [this.smallMat]);
  }

  /** the panel tilts by one board pixel (plan 4.5.6) */
  override flash(building: string, t: number, dur = 0.35): boolean {
    if (building === "tap") {
      this.tapAt = t;
      return true;
    }
    // purchase: the new part is inverted for one frame or two
    return super.flash(building, t, Math.min(dur, 0.06));
  }

  sunDisc(): Disc | null {
    // board px with origin bottom left (like the flare overlay)
    return { x: this.sun.cx, y: this.res - this.sun.cy, r: this.sun.r };
  }
  private res = 1;

  private fold(): number {
    return FOLD[Math.max(0, Math.min(3, this.step))];
  }

  override layout(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    const open = v.panelOpen ?? true;
    const want = open ? 3 : 0;
    if (this.step < 0 || ctx.reduced) {
      if (this.step >= 0 && this.step < 3 && want === 3) this.wobble = 0;
      this.step = want;
      this.stepAt = t;
    } else if (this.step !== want && t - this.stepAt >= STEP) {
      this.step += want > this.step ? 1 : -1;
      this.stepAt = t;
      if (this.step === 3) this.wobble = 2;
    }
    const pairs = 1 + Math.min(Math.max(0, Math.floor(v.wings)), MAX_PAIRS - 1);
    this.pairs = pairs;
    const f = ctx.field;
    const fold = this.fold();
    this.spanW = 2 * (ARM + PW * fold) + 0.08;
    let top = PH / 2, bot = -PH / 2;
    for (let i = 0; i < pairs; i++) {
      top = Math.max(top, PAIR_Y[i] + PH / 2);
      bot = Math.min(bot, PAIR_Y[i] - PH / 2);
    }
    top = Math.max(top, 0.62);
    const spanH = top - bot;
    // world per board px: open 55 % of the field width (portrait) or 35 % of the short side;
    // folded 50 % / 30 % so the first picture shows a big satellite
    const frac = portrait(f) ? (open || this.step > 0 ? 0.55 : 0.5) : this.step > 0 ? 0.35 : 0.45;
    const k = Math.max(this.spanW / (frac * short(f)), spanH / (0.44 * f.sh));
    const fitT = (k * short(f)) / 2;
    const animating = this.step !== want || t - this.stepAt < STEP;
    this.fit = !this.fitSet || animating || Math.abs(fitT - this.fit) / fitT < 0.002 ? fitT : this.fit + (fitT - this.fit) * Math.min(1, ctx.dt * 3);
    this.fitSet = true;
    this.k = (this.fit * 2) / short(f);
    this.target.set(0, (top + bot) / 2, 0);
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    const red = ctx.reduced;
    this.sat.rotation.y = red ? 0.12 : 0.12 + 0.1 * Math.sin(t * 0.05);
    let rz = red ? 0 : 0.02 * Math.sin(t * 0.031);
    // tap: tilt by one board pixel for 80 ms; wobble after unfolding: 2 frames
    const onePx = (this.k * 2) / this.spanW;
    if (t - this.tapAt < 0.08) rz += onePx;
    if (this.wobble > 0) {
      rz -= onePx;
      this.wobble--;
    }
    this.sat.rotation.z = rz;
    this.ssGroup.rotation.y = red ? 0 : t * 0.01;
    const fold = this.fold();
    this.sides[0].scale.x = -fold;
    this.sides[1].scale.x = fold;
    this.scene.updateMatrixWorld(true);

    const pairs = this.pairs;
    this.trussMat.uniforms.uCount.value = pairs;
    this.lineMat.uniforms.uCount.value = pairs;
    this.panelMat.uniforms.uCells.value = Math.min(60, Math.max(0, v.cells));
    this.panelMat.uniforms.uPairs.value = pairs;
    this.smallMat.uniforms.uCount.value = Math.min(12, Math.max(0, v.smallsats));

    const satPx = toPx(this.sat.getWorldPosition(new Vector3()), ctx.camera, ctx.res);
    const L = new Vector3(0.6, 0.45, 0.5).normalize().transformDirection(ctx.camera.matrixWorldInverse);
    for (const m of [this.body.material, this.panelMat] as ReturnType<typeof flatMaterial>[]) {
      m.uniforms.uCenter.value.copy(satPx);
      (m.uniforms.uLight.value as Vector3).copy(L);
    }
    this.applyFlashes(t);
  }

  override focusPx(ctx: FrameCtx): Rect | null {
    const fold = this.fold();
    let top = PH / 2, bot = -PH / 2;
    for (let i = 0; i < this.pairs; i++) {
      top = Math.max(top, PAIR_Y[i] + PH / 2);
      bot = Math.min(bot, PAIR_Y[i] - PH / 2);
    }
    const half = ARM + PW * fold;
    return projectRect(boxCorners(-half, half, Math.min(bot, -0.31), Math.max(top, 0.62), -0.21, 0.21), this.sat, ctx.camera, ctx.res);
  }

  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const f = ctx.field;
    const t = ctx.t;
    this.res = ctx.res.y;
    const bg = this.bg, fg = this.fg;
    const fresh = bg.size(ctx.res.x, ctx.res.y);
    fg.size(ctx.res.x, ctx.res.y);
    const e = earthPlace1(f);
    const sun = sunPlace1(f);
    this.sun = sun;
    // paint to the board edge on the right and bottom: the scale column and the dock are opaque and cover
    // it when shown; clipping to the field left hard vertical cuts while they were still hidden (review)
    const clip = { x: f.x, y: f.y, w: Math.max(f.w, ctx.res.x - f.x), h: Math.max(f.h, ctx.res.y - f.y) };
    const ghost = v.ghost ?? null;
    const lights = v.earthLights ?? 0.3;
    const beam = v.beam ?? false;
    const key = [f.x, f.y, f.w, f.h, f.sw, f.sh, Math.round(lights * 400), ghost, Math.round((v.ghostFill ?? 0) * 40), beam ? 1 : 0, v.reducedMotion ? 0 : Math.floor(t), ghost ? Math.floor(t * 4) % 4 : 0].join(",");
    if (fresh || key !== bg.key) {
      bg.key = key;
      const b = bg.buf;
      b.clear();
      paintSun(b, sun.cx, sun.cy, sun.r, clip, v.reducedMotion ? 0 : Math.floor(t * 2) / 2, v.reducedMotion);
      const st = drawEarth(b, e, v, t, clip, { bright: beam });
      this.kiruna = st.kiruna;
      this.ghost = ghost ? ghostRect(f, ghost, 0.75, 0.2) : null;
      if (ghost && this.ghost) paintGhost(b, ghost, this.ghost, v.ghostFill ?? 0, t);
      probePixel(bg);
      bg.commit();
    }
    ctx.stats.earth = { cx: e.cx, cy: e.cy, r: e.R };

    // foreground: beam and brackets, every frame while active
    const hl = v.highlight ?? null;
    const flareHl = hl === "flare";
    const fkey = beam || hl ? "on" : "off";
    if (fkey === "on" || fg.key !== "off") {
      fg.key = fkey;
      const b = fg.buf;
      b.clear();
      if (beam && this.kiruna) {
        const sp = toPx(this.sat.getWorldPosition(new Vector3()), ctx.camera, ctx.res);
        const sx = sp.x, sy = ctx.res.y - sp.y + 0.3 / this.k;
        const boost = v.boostLeft > 0;
        // dashes travel 1 board px per frame towards Earth
        b.line(sx, sy, this.kiruna.x, this.kiruna.y - 1, I, boost ? 0 : 3, v.reducedMotion ? 0 : -ctx.frameNo);
      }
      if (hl === "panel") {
        const r = this.focusPx(ctx);
        if (r) paintBrackets(b, r, t, v.reducedMotion);
      } else if (hl === "ghost" && this.ghost) paintBrackets(b, this.ghost, t, v.reducedMotion);
      else if (flareHl && this.flareRect) paintBrackets(b, this.flareRect, t, v.reducedMotion);
      fg.commit();
    }
  }
  /** set by the scene (board px, top-left origin) for the flare brackets */
  flareRect: Rect | null = null;
}

function boxEdges(w: number, h: number, d: number): BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2;
  const c = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
  const p: number[] = [];
  for (const i of e) p.push(...c[i]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  return g;
}

/**
 * Panel faces of one side in hinge coordinates (x 0..PW; aCell: main pair 0..59 in fill order,
 * wing pairs -(pair+1) so they are "filled" once visible) and grid lines (aI = pair).
 */
function buildPanels(side: number): { faces: BufferGeometry; lines: BufferGeometry } {
  const fp: number[] = [], fn: number[] = [], fc: number[] = [];
  const lp: number[] = [], li: number[] = [];
  const cw = PW / COLS, ch = PH / ROWS;
  for (let pair = 0; pair < MAX_PAIRS; pair++) {
    const y0 = PAIR_Y[pair];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // fill order: from the body outwards, alternating sides, row by row from the middle
        const order = pair === 0 ? (c * ROWS + rowOrder(r)) * 2 + (side > 0 ? 1 : 0) : -1;
        const cell = pair === 0 ? order : -(pair + 1);
        const ax = c * cw + 0.012, bx = (c + 1) * cw - 0.012;
        const ay = y0 - PH / 2 + r * ch + 0.012, by = y0 - PH / 2 + (r + 1) * ch - 0.012;
        const quad = [ax, ay, bx, ay, bx, by, ax, ay, bx, by, ax, by];
        for (let k = 0; k < 6; k++) {
          fp.push(quad[k * 2], quad[k * 2 + 1], 0);
          fn.push(0, 0, 1);
          fc.push(cell);
        }
      }
    }
    const yb = y0 - PH / 2, yt = y0 + PH / 2;
    const seg = (a: number, b: number, c: number, d: number) => {
      lp.push(a, b, 0, c, d, 0);
      li.push(pair, pair);
    };
    seg(0, yb, PW, yb);
    seg(0, yt, PW, yt);
    seg(0, yb, 0, yt);
    seg(PW, yb, PW, yt);
    for (let c = 1; c < COLS; c++) seg(c * cw, yb, c * cw, yt);
    for (let r = 1; r < ROWS; r++) seg(0, yb + r * ch, PW, yb + r * ch);
  }
  const faces = new BufferGeometry();
  faces.setAttribute("position", new Float32BufferAttribute(fp, 3));
  faces.setAttribute("normal", new Float32BufferAttribute(fn, 3));
  faces.setAttribute("aCell", new Float32BufferAttribute(fc, 1));
  const lines = new BufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute(lp, 3));
  lines.setAttribute("aI", new Float32BufferAttribute(li, 1));
  return { faces, lines };
}

/** arms from the body to the hinges and the truss to the wing pairs (aI = pair) */
function buildTruss(): BufferGeometry {
  const tp: number[] = [], ti: number[] = [];
  for (let pair = 0; pair < MAX_PAIRS; pair++) {
    const y0 = PAIR_Y[pair];
    for (const side of [-1, 1]) {
      tp.push(side * (pair === 0 ? 0.25 : 0), y0, 0, side * ARM, y0, 0);
      ti.push(pair, pair);
    }
    if (pair > 0) {
      tp.push(0, Math.sign(y0) * 0.31, 0, 0, y0, 0);
      ti.push(pair, pair);
    }
  }
  const truss = new BufferGeometry();
  truss.setAttribute("position", new Float32BufferAttribute(tp, 3));
  truss.setAttribute("aI", new Float32BufferAttribute(ti, 1));
  return truss;
}

function rowOrder(r: number): number {
  // middle row first, then alternating outwards: 2,1,3,0,4
  return [3, 1, 0, 2, 4][r];
}
