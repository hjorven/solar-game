// Shared building blocks for the five boards (Tafeln).
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import type { Phase, SceneEvent, SceneView } from "../types.ts";
import { coronaMaterial, DETAIL, pointsMaterial, sphereMaterial, type Globals, type SphereOpts } from "../shaders/materials.ts";
import type { FieldInsets } from "../camera.ts";
import type { Field } from "../paint/boards.ts";
import type { Rect } from "../paint/pixbuf.ts";
import { isLayerGeometry, PixLayer } from "./layer.ts";

/** measurements the boards leave for tests and techInfo (board px, top-left origin) */
export interface BoardStats {
  earth: { cx: number; cy: number; r: number } | null;
}

export interface FrameCtx {
  view: SceneView;
  /** scene time in seconds (monotonic) */
  t: number;
  dt: number;
  camera: PerspectiveCamera;
  res: Vector2;
  g: Globals;
  reduced: boolean;
  /** max sail points for this board (quality, resolution) */
  maxPoints: number;
  /** visible field in board px (top-left origin) and the field that sets the scale (keepFit) */
  field: Field;
  ins: FieldInsets;
  sizeIns: FieldInsets;
  /** rendered frames (for 1-px-per-frame motion) */
  frameNo: number;
  stats: BoardStats;
}

export interface Disc {
  x: number;
  y: number;
  r: number;
}

const _v = new Vector3();
const _w = new Vector3();

/** Project a world point to board pixels (origin bottom-left, like gl_FragCoord). */
export function toPx(p: Vector3, cam: PerspectiveCamera, res: Vector2, out = new Vector2()): Vector2 {
  _v.copy(p).project(cam);
  return out.set((_v.x * 0.5 + 0.5) * res.x, (_v.y * 0.5 + 0.5) * res.y);
}

/** Projected radius (board pixels) of a sphere of world radius r at world point p. */
export function radiusPx(p: Vector3, r: number, cam: PerspectiveCamera, res: Vector2): number {
  const d = _w.copy(p).sub(cam.position).length();
  const f = res.y / 2 / Math.tan((cam.fov * Math.PI) / 360);
  return (r * f) / Math.sqrt(Math.max(1e-6, d * d - r * r));
}

export class SilPx extends Vector2 {
  r = 0;
}

const _c = new Vector3();
const _k = new Vector3();
const _d = new Vector3();
const _z = new Vector3(0, 0, -1);
/**
 * Projected outline of a sphere (perspective): the tangent cone is cut along the plane through the
 * optical axis, both tangent directions are projected; centre = midpoint, radius = half distance.
 * For big spheres off-axis (Earth's limb) the projected centre of the sphere is far off.
 */
export function silhouette(p: Vector3, r: number, cam: PerspectiveCamera, res: Vector2, out: SilPx): SilPx {
  _c.copy(p).applyMatrix4(cam.matrixWorldInverse);
  const d = _c.length();
  const f = res.y / 2 / Math.tan((cam.fov * Math.PI) / 360);
  if (d <= r * 1.0001) {
    out.set(res.x / 2, res.y / 2);
    out.r = 1e5;
    return out;
  }
  const a = Math.asin(r / d);
  _c.divideScalar(d);
  _k.crossVectors(_c, _z);
  if (_k.lengthSq() < 1e-10) _k.set(1, 0, 0);
  _k.normalize();
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  for (let i = 0; i < 2; i++) {
    _d.copy(_c).applyAxisAngle(_k, i ? -a : a);
    const z = Math.min(-1e-4, _d.z);
    const x = res.x / 2 + (f * _d.x) / -z, y = res.y / 2 + (f * _d.y) / -z;
    if (i) { x1 = x; y1 = y; } else { x0 = x; y0 = y; }
  }
  out.set((x0 + x1) / 2, (y0 + y1) / 2);
  out.r = Math.hypot(x1 - x0, y1 - y0) / 2;
  return out;
}

/** Sphere drawn analytically from its projected disc (exact circles, anchored raster). */
export class Body {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  radius: number;
  readonly world = new Vector3();
  readonly px = new SilPx();
  rPx = 0;
  constructor(g: Globals, radius: number, o: SphereOpts, segments = 48) {
    this.mat = sphereMaterial(g, o);
    this.mesh = new Mesh(SPHERE(segments), this.mat);
    this.radius = radius;
    this.mesh.scale.setScalar(radius * 1.04);
  }
  setRadius(r: number): void {
    this.radius = r;
    this.mesh.scale.setScalar(r * 1.04);
  }
  /** call after camera and parents are updated; lightWorld = world position of the light source or a direction (dir=true) */
  update(ctx: FrameCtx, light: Vector3, dir = false): void {
    this.mesh.updateWorldMatrix(true, false);
    this.mesh.getWorldPosition(this.world);
    silhouette(this.world, this.radius, ctx.camera, ctx.res, this.px);
    this.rPx = this.px.r;
    const u = this.mat.uniforms;
    u.uCenter.value.copy(this.px);
    u.uRadius.value = this.rPx;
    const L = u.uLight.value as Vector3;
    if (dir) L.copy(light);
    else L.copy(light).sub(this.world);
    L.transformDirection(ctx.camera.matrixWorldInverse);
    // the disc is drawn in screen space: use a light direction that is consistent with it
    L.normalize();
  }
  disc(): Disc {
    return { x: this.px.x, y: this.px.y, r: this.rPx };
  }
}

const sphereCache = new Map<number, SphereGeometry>();
function SPHERE(seg: number): SphereGeometry {
  let s = sphereCache.get(seg);
  if (!s) {
    s = new SphereGeometry(1, seg, Math.round(seg * 0.66));
    sphereCache.set(seg, s);
  }
  return s;
}
function isShared(geo: BufferGeometry): boolean {
  if (geo === quad || isLayerGeometry(geo)) return true;
  for (const s of sphereCache.values()) if (s === geo) return true;
  return false;
}
export function disposeShared(): void {
  for (const s of sphereCache.values()) s.dispose();
  sphereCache.clear();
  quad?.dispose();
  quad = null;
}

let quad: PlaneGeometry | null = null;
export function QUAD(): PlaneGeometry {
  if (!quad) quad = new PlaneGeometry(2, 2);
  return quad;
}

/** Star in accent with corona and its own Bayer raster. */
export interface StarStyle {
  radius: number;
  gain: number; // brightness of the disc
  corona: number; // corona level
  fall: number; // corona falloff
  turb: number; // restless corona (red dwarf)
  coarse: number; // raster cell size (red giant 2)
  pulse: number; // brightness pulse amplitude (blue giant)
}

export function starStyle(look: number, scale = 1): StarStyle {
  const base: StarStyle = { radius: 1, gain: 0.8, corona: 0.42, fall: 3.4, turb: 0, coarse: 1, pulse: 0 };
  switch (look) {
    case 2: Object.assign(base, { radius: 0.62, gain: 0.6, corona: 0.5, fall: 2.6, turb: 2.2 }); break;
    case 3: Object.assign(base, { radius: 0.85, gain: 0.75 }); break;
    case 4: Object.assign(base, { radius: 0.8 }); break;
    case 5: Object.assign(base, { radius: 0.55, gain: 1.05, corona: 0.55, fall: 2.2 }); break;
    case 6: Object.assign(base, { radius: 1.35, gain: 0.85, corona: 0.45, pulse: 0.09 }); break;
    case 7: Object.assign(base, { radius: 1.9, gain: 0.62, corona: 0.32, fall: 2.8, coarse: 2 }); break;
  }
  base.radius *= scale;
  return base;
}

export class Star {
  readonly group = new Object3D();
  readonly body: Body;
  readonly corona: Mesh;
  readonly cmat: ShaderMaterial;
  style: StarStyle;
  private dimmed = 0;
  constructor(g: Globals, style: StarStyle, ink = false) {
    this.style = style;
    this.body = new Body(g, style.radius, { mode: "bayer", detail: DETAIL.star, idx: ink ? 1 : 2, gain: style.gain, ambient: 0, coarse: style.coarse, seed: 3.1 });
    this.cmat = coronaMaterial(g);
    this.cmat.uniforms.uIdx.value = ink ? 1 : 2;
    this.corona = new Mesh(QUAD(), this.cmat);
    this.corona.renderOrder = -1;
    this.group.add(this.body.mesh, this.corona);
    this.applyStyle(style);
  }
  applyStyle(s: StarStyle): void {
    this.style = s;
    this.body.setRadius(s.radius);
    const u = this.cmat.uniforms;
    u.uFall.value = s.fall;
    u.uTurb.value = s.turb;
    u.uCoarse.value = s.coarse;
    this.body.mat.uniforms.uCoarse.value = s.coarse;
    this.corona.scale.setScalar(s.radius * 3.2);
  }
  /** dim 0..1 = covered fraction (final act); dark = done (black disc) */
  update(ctx: FrameCtx, dim: number, dark: boolean): void {
    this.dimmed = dim;
    const s = this.style;
    this.corona.quaternion.copy(ctx.camera.quaternion);
    const pulse = s.pulse && !ctx.reduced ? 1 + s.pulse * Math.sin(ctx.t * Math.PI * 2 * 0.12) : 1;
    const bu = this.body.mat.uniforms;
    bu.uGain.value = s.gain * pulse * (1 - 0.92 * dim);
    bu.uDark.value = dark ? 1 : 0;
    this.body.update(ctx, new Vector3(0, 0, 1), true);
    const cu = this.cmat.uniforms;
    cu.uCenter.value.copy(this.body.px);
    cu.uRadius.value = this.body.rPx;
    cu.uLevel.value = s.corona * pulse * (1 - 0.95 * dim);
    cu.uBreath.value = ctx.reduced ? 0 : 1;
    this.corona.visible = !dark && this.dimmed < 0.995;
  }
}

/** Background star field on a large sphere (ink, single pixels). */
export function starField(g: Globals, radius: number, count = 5200, seed = 1): Points {
  const pos = new Float32Array(count * 3);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * r * radius;
    pos[i * 3 + 1] = u * radius;
    pos[i * 3 + 2] = Math.sin(a) * r * radius;
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  const p = new Points(geo, pointsMaterial(g, { idx: 1 }));
  p.renderOrder = -2;
  p.frustumCulled = false;
  return p;
}

/** Dotted ellipse/circle in the XZ plane (rotate the returned object for tilt). */
export function dottedOrbit(g: Globals, radius: number, dots: number, idx = 1, rz = radius): Points {
  const pos = new Float32Array(dots * 3);
  for (let i = 0; i < dots; i++) {
    const a = (i / dots) * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * radius;
    pos[i * 3 + 2] = Math.sin(a) * rz;
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  const p = new Points(geo, pointsMaterial(g, { idx }));
  p.frustumCulled = false;
  return p;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Base class: scene, camera defaults, flash bookkeeping. */
export abstract class Board {
  abstract readonly phase: Phase;
  readonly scene = new Scene();
  /** radius (board units) that must fit the view at zoom 1 */
  fit = 3;
  yaw = 0;
  pitch = 0.3;
  fov = 30;
  /** world point the camera orbits */
  readonly target = new Vector3();
  /** where the target appears in the field (fractions, 0,0 top left) */
  ax = 0.5;
  ay = 0.5;
  /** 2D layers: behind the 3D objects (after the star field) and on top */
  readonly bg = new PixLayer(-1);
  readonly fg = new PixLayer(50);
  protected flashes: { keys: string[]; mats: ShaderMaterial[]; until: number }[] = [];
  protected readonly g: Globals;
  constructor(g: Globals) {
    this.g = g;
    this.scene.add(this.bg.mesh, this.fg.mesh);
  }
  /** set fit / target / ax / ay for the field before the camera is placed */
  layout(_ctx: FrameCtx): void {}
  abstract update(ctx: FrameCtx): void;
  /** paint the 2D layers (after update, camera placed). Default: probe pixel only */
  paint(ctx: FrameCtx): void {
    const L = this.bg;
    const fresh = L.size(ctx.res.x, ctx.res.y);
    if (fresh || L.key !== "probe") {
      L.buf.clear();
      probePixel(L);
      L.key = "probe";
      L.commit();
    }
    this.fg.size(ctx.res.x, ctx.res.y);
  }
  /** main object of the board in board px (top-left origin) */
  focusPx(_ctx: FrameCtx): Rect | null {
    return null;
  }
  /** star disc in board pixels (for the flare arc); null = no star on this board */
  sunDisc(): Disc | null {
    return null;
  }
  protected addFlash(keys: string[], mats: ShaderMaterial[]): void {
    this.flashes.push({ keys, mats, until: -1 });
  }
  flash(building: string, t: number, dur = 0.35): boolean {
    const b = building.toLowerCase();
    let hit = false;
    for (const f of this.flashes) {
      if (f.keys.some((k) => b.includes(k))) {
        f.until = t + dur;
        hit = true;
      }
    }
    return hit;
  }
  protected applyFlashes(t: number): void {
    for (const f of this.flashes) {
      const on = t < f.until ? 1 : 0;
      for (const m of f.mats) m.uniforms.uFlash.value = on;
    }
  }
  event(_e: SceneEvent, _t: number): void {}
  /** rebuild resolution-dependent geometry (sail points) */
  resize(_maxPoints: number, _minDim: number): void {}
  dispose(): void {
    this.bg.dispose();
    this.fg.dispose();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry && !isShared(m.geometry)) m.geometry.dispose();
      const mat = m.material as ShaderMaterial | undefined;
      if (mat && typeof mat.dispose === "function") mat.dispose();
    });
  }
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

/** bottom-left board pixel is always ground: the probe (plan 5.1 point 3) reads it */
export function probePixel(L: PixLayer): void {
  L.buf.set(0, L.buf.h - 1, 1);
}

const _b = new Vector3();
/** projected bounding rect (board px, top-left origin) of local corners transformed by m */
export function projectRect(corners: Vector3[], obj: Object3D, cam: PerspectiveCamera, res: Vector2): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of corners) {
    _b.copy(c).applyMatrix4(obj.matrixWorld).project(cam);
    const x = (_b.x * 0.5 + 0.5) * res.x, y = (1 - (_b.y * 0.5 + 0.5)) * res.y;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function boxCorners(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Vector3[] {
  const out: Vector3[] = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) out.push(new Vector3(x, y, z));
  return out;
}
