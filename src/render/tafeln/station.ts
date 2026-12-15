// Board 2: space station (plan 3.5): station big at (0.45 / 0.42) of the field, 60 % wide; Earth in
// the lower quarter with lights (2D layer), satellites as dots, outline of the moon base top right.
// Every Station Module docks onto a tree (up to 30 visible), Mirror Sails are bright plates.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, LineSegments, Mesh, Object3D, PlaneGeometry, Vector3 } from "three";
import { flatMaterial, lineMaterial, type Globals } from "../shaders/materials.ts";
import { Board, boxCorners, probePixel, projectRect, starField, toPx, type FrameCtx } from "./common.ts";
import { drawEarth, earthPlace2, ghostRect, paintBrackets, paintGhost, portrait, short } from "../paint/boards.ts";
import { I, type Rect } from "../paint/pixbuf.ts";

const MAX_MODULES = 30;
const MAX_MIRRORS = 12;

/** module slots: main axis grows outwards, branches up/down */
function moduleSlots(): Vector3[] {
  const s: Vector3[] = [];
  const dx = 0.085, dy = 0.07;
  for (let j = 1; s.length < MAX_MODULES; j++) {
    s.push(new Vector3(dx * j, 0, 0), new Vector3(-dx * j, 0, 0));
    if (j >= 1) s.push(new Vector3(dx * j, dy, 0), new Vector3(-dx * j, -dy, 0));
    if (j >= 2) s.push(new Vector3(dx * (j - 1), -dy, 0), new Vector3(-dx * (j - 1), dy, 0));
  }
  return s.slice(0, MAX_MODULES);
}

export class StationBoard extends Board {
  readonly phase = 2 as const;
  private ghost: Rect | null = null;
  private radius = 0.5;
  private station = new Object3D();
  private stPivot = new Object3D();
  private modMat;
  private mods: Mesh[] = [];
  private mirMat;
  private mirrors: Mesh[] = [];
  private panelMat;
  private truss: LineSegments;
  private light = new Vector3(-0.8, 0.35, 0.55).normalize();

  constructor(g: Globals) {
    super(g);
    this.fit = 2.05;
    this.pitch = 0.32;
    this.yaw = 0.0;
    this.ax = 0.45;
    this.ay = 0.42;
    this.scene.add(starField(g, 400, 5200, 2));
    this.stPivot.add(this.station);
    this.scene.add(this.stPivot);

    // station: core + modules + two solar wings (scaled up for readability)
    this.modMat = flatMaterial(g, { level: 0.95, ambient: 0.45 });
    const box = new BoxGeometry(0.075, 0.05, 0.05);
    const core = new Mesh(new BoxGeometry(0.1, 0.06, 0.06), this.modMat);
    this.station.add(core);
    for (const p of moduleSlots()) {
      const m = new Mesh(box, this.modMat);
      m.position.copy(p);
      if (p.y !== 0) m.rotation.z = Math.PI / 2;
      this.mods.push(m);
      this.station.add(m);
    }
    this.panelMat = flatMaterial(g, { level: 0.55, ambient: 0.6, double: true });
    const pg = new PlaneGeometry(0.15, 0.4);
    for (const sx of [-1, 1]) {
      const pm = new Mesh(pg, this.panelMat);
      pm.position.set(0, 0, sx * 0.3);
      pm.rotation.x = Math.PI / 2;
      pm.rotation.z = Math.PI / 2;
      this.station.add(pm);
    }
    const tg = new BufferGeometry();
    tg.setAttribute("position", new Float32BufferAttribute([0, 0, -0.5, 0, 0, 0.5], 3));
    this.truss = new LineSegments(tg, lineMaterial(g, 1));
    this.station.add(this.truss);

    this.mirMat = flatMaterial(g, { level: 0.8, ambient: 0.5, double: true });
    const mg = new PlaneGeometry(0.08, 0.08);
    for (let i = 0; i < MAX_MIRRORS; i++) {
      const m = new Mesh(mg, this.mirMat);
      const a = (i / MAX_MIRRORS) * Math.PI * 2;
      const r = 0.36 + (i % 2) * 0.08;
      m.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.75, 0.05 * Math.sin(a * 3));
      m.rotation.set(0.5, 0.3 + a, 0);
      this.mirrors.push(m);
      this.station.add(m);
    }
    this.station.scale.setScalar(1.6);
    this.addFlash(["tap", "module"], [this.modMat]);
    this.addFlash(["mirror"], [this.mirMat]);
  }

  override layout(ctx: FrameCtx): void {
    const v = ctx.view;
    const n = Math.min(MAX_MODULES, Math.max(0, Math.floor(v.modules)));
    const nm = Math.min(MAX_MIRRORS, Math.max(0, Math.floor(v.mirrors)));
    // bounding radius of what is built (station grows into its frame, no pumping while it turns)
    // modules and the solar wings set the frame; mirror sails may reach beyond it
    let r = 0.52;
    for (let i = 0; i < n; i++) r = Math.max(r, this.mods[i].position.length() + 0.06);
    void nm;
    const rad = r * 1.6;
    this.radius = this.radius === 0.5 ? rad : this.radius + (rad - this.radius) * Math.min(1, ctx.dt * 3);
    const f = ctx.field;
    const frac = portrait(f) ? 0.6 : 0.4;
    const k = (2 * this.radius) / (frac * short(f));
    this.fit = (k * short(f)) / 2;
    this.target.set(0, 0, 0);
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    this.station.position.set(0, 0, 0);
    this.station.rotation.y = ctx.reduced ? 1.2 : 1.2 + 0.2 * Math.sin(t * 0.04);
    this.station.rotation.x = 0.12;
    this.scene.updateMatrixWorld(true);

    const n = Math.min(MAX_MODULES, Math.max(0, Math.floor(v.modules)));
    this.mods.forEach((m, i) => (m.visible = i < n));
    const nm = Math.min(MAX_MIRRORS, Math.max(0, Math.floor(v.mirrors)));
    this.mirrors.forEach((m, i) => (m.visible = i < nm));

    const c = toPx(this.station.getWorldPosition(new Vector3()), ctx.camera, ctx.res);
    const L = this.light.clone().transformDirection(ctx.camera.matrixWorldInverse);
    for (const m of [this.modMat, this.panelMat, this.mirMat]) {
      m.uniforms.uCenter.value.copy(c);
      (m.uniforms.uLight.value as Vector3).copy(L);
    }
    this.applyFlashes(t);
  }

  override focusPx(ctx: FrameCtx): Rect | null {
    const r = this.radius / 1.6;
    return projectRect(boxCorners(-r, r, -r * 0.8, r * 0.8, -r * 0.3, r * 0.3), this.station, ctx.camera, ctx.res);
  }

  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const f = ctx.field;
    const t = ctx.t;
    const bg = this.bg, fg = this.fg;
    const fresh = bg.size(ctx.res.x, ctx.res.y);
    fg.size(ctx.res.x, ctx.res.y);
    const e = earthPlace2(f);
    // paint to the board edge on the right and bottom: the scale column and the dock are opaque and cover
    // it when shown; clipping to the field left hard vertical cuts while they were still hidden (review)
    const clip = { x: f.x, y: f.y, w: Math.max(f.w, ctx.res.x - f.x), h: Math.max(f.h, ctx.res.y - f.y) };
    const ghost = v.ghost ?? null;
    const sats = Math.min(24, 6 + Math.floor(Math.max(0, v.smallsats)) + Math.floor(Math.max(0, v.cells) / 12));
    const tick = v.reducedMotion ? 0 : Math.floor(t * 2);
    const key = [f.x, f.y, f.w, f.h, f.sw, f.sh, Math.round((v.earthLights ?? 0.3) * 400), ghost, Math.round((v.ghostFill ?? 0) * 40), sats, tick].join(",");
    if (fresh || key !== bg.key) {
      bg.key = key;
      const b = bg.buf;
      b.clear();
      drawEarth(b, e, v, t, clip);
      // satellites as 2x2 dots on two arcs above the limb, drifting 1 px per half second
      for (let i = 0; i < sats; i++) {
        const lane = i % 2;
        const span = f.w + 20;
        const x = f.x - 10 + ((((i * 0.618034) % 1) * span + tick * (lane ? 1 : -1)) % span + span) % span;
        const dx = x - e.cx;
        const rr = e.R + (lane ? 0.05 : 0.09) * f.h;
        const y = e.cy - Math.sqrt(Math.max(0, rr * rr - dx * dx));
        if (y > f.y + 2 && y < f.y + f.h) b.rect(x, y, 2, 2, I);
      }
      this.ghost = ghost ? ghostRect(f, ghost, 0.82, 0.15) : null;
      if (ghost && this.ghost) paintGhost(b, ghost, this.ghost, v.ghostFill ?? 0, t);
      probePixel(bg);
      bg.commit();
    }
    ctx.stats.earth = { cx: e.cx, cy: e.cy, r: e.R };
    const hl = v.highlight ?? null;
    if (hl || fg.key !== "off") {
      fg.key = hl ? "on" : "off";
      fg.buf.clear();
      if (hl === "ghost" && this.ghost) paintBrackets(fg.buf, this.ghost, t, v.reducedMotion);
      else if (hl === "panel") {
        const r = this.focusPx(ctx);
        if (r) paintBrackets(fg.buf, r, t, v.reducedMotion);
      }
      fg.commit();
    }
  }
}
