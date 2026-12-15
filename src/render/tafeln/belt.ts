// Board 4: inner solar system seen obliquely from above. Sun (accent), dotted planet orbits,
// Earth-Moon as a double point, the asteroid belt as a band of points, every Sail Foundry as its
// own little cross with a flag (up to 40), ore tugs shuttling, first sails drifting sunwards.
import { BufferGeometry, Float32BufferAttribute, LineSegments, Points, Vector3 } from "three";
import { DETAIL, lineMaterial, pointsMaterial, type Globals } from "../shaders/materials.ts";
import { Board, Body, boxCorners, dottedOrbit, probePixel, projectRect, rng, Star, starField, starStyle, toPx, type Disc, type FrameCtx } from "./common.ts";
import { ghostRect, paintBrackets, paintEarthMarker, paintGhost } from "../paint/boards.ts";
import type { Rect } from "../paint/pixbuf.ts";

const PLANETS = [
  { r: 0.62, size: 0.045, speed: 0.06 },
  { r: 0.95, size: 0.07, speed: 0.035 },
  { r: 1.3, size: 0.075, speed: 0.025 }, // Earth
  { r: 1.72, size: 0.055, speed: 0.018 },
];
const BELT_IN = 2.15, BELT_OUT = 2.85;
const FOUNDRY_R = 2.05;
const GOLDEN = 2.399963;
const MAX_FOUNDRIES = 40;
const MAX_TUGS = 60;
const MAX_SAILS = 90;

export class BeltBoard extends Board {
  readonly phase = 4 as const;
  private star: Star;
  private planets: Body[] = [];
  private moonDot: Points;
  private beltMat;
  private foundryMat;
  private tugMat;
  private sailMat;

  constructor(g: Globals) {
    super(g);
    this.fit = 3.0;
    this.ax = 0.5;
    this.ay = 0.45;
    this.pitch = 0.78;
    this.yaw = 0.2;
    this.scene.add(starField(g, 400, 5200, 4));

    this.star = new Star(g, { ...starStyle(1), radius: 0.26, corona: 0.55, fall: 1.7 });
    this.scene.add(this.star.group);

    for (const p of PLANETS) {
      const o = dottedOrbit(g, p.r, Math.round(p.r * 150));
      this.scene.add(o);
      const b = new Body(g, p.size, { mode: "bayer", detail: DETAIL.none, idx: 1, rim: true, gain: 1.3, ambient: 0.05 }, 24);
      this.planets.push(b);
      this.scene.add(b.mesh);
    }
    const md = new BufferGeometry();
    md.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
    this.moonDot = new Points(md, pointsMaterial(g, { idx: 1 }));
    this.moonDot.frustumCulled = false;
    this.scene.add(this.moonDot);

    const r = rng(44);
    // belt
    const NB = 3200;
    const bp = new Float32Array(NB * 3), bh = new Float32Array(NB);
    for (let i = 0; i < NB; i++) {
      const a = r() * Math.PI * 2;
      const t = (r() + r() + r()) / 3;
      const rr = BELT_IN + (BELT_OUT - BELT_IN) * t;
      bp.set([Math.cos(a) * rr, (r() - 0.5) * 0.08, Math.sin(a) * rr], i * 3);
      bh[i] = r();
    }
    const bg = new BufferGeometry();
    bg.setAttribute("position", new Float32BufferAttribute(bp, 3));
    bg.setAttribute("aH", new Float32BufferAttribute(bh, 1));
    this.beltMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aH; uniform float uUsed;`,
      body: /* glsl */ `
        vis = aH >= uUsed ? 1.0 : 0.0;
        float rr = length(position.xz);
        float a = -uTime * 0.02 / (rr * sqrt(rr));
        pos = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
      `,
      uniforms: { uUsed: { value: 0 } },
    });
    const belt = new Points(bg, this.beltMat);
    belt.frustumCulled = false;
    this.scene.add(belt);

    // foundries: cross on the belt plane + pole with a flag, one geometry, aI = foundry index
    const fp: number[] = [], fi: number[] = [];
    const s = 0.055;
    for (let i = 0; i < MAX_FOUNDRIES; i++) {
      const a = i * GOLDEN;
      const c = new Vector3(Math.cos(a) * FOUNDRY_R, 0, Math.sin(a) * FOUNDRY_R);
      const seg = [
        [-s, 0, 0], [s, 0, 0],
        [0, 0, -s], [0, 0, s],
        [0, 0, 0], [0, s * 2.4, 0],
        [0, s * 2.4, 0], [s * 1.3, s * 1.95, 0],
        [s * 1.3, s * 1.95, 0], [0, s * 1.5, 0],
      ];
      for (const v of seg) {
        fp.push(c.x + v[0], c.y + v[1], c.z + v[2]);
        fi.push(i);
      }
    }
    const fg = new BufferGeometry();
    fg.setAttribute("position", new Float32BufferAttribute(fp, 3));
    fg.setAttribute("aI", new Float32BufferAttribute(fi, 1));
    this.foundryMat = lineMaterial(g, 1, true);
    this.scene.add(new LineSegments(fg, this.foundryMat));

    // tugs: shuttle between a belt rock and their foundry
    const tp = new Float32Array(MAX_TUGS * 3), ti = new Float32Array(MAX_TUGS), tph = new Float32Array(MAX_TUGS);
    for (let i = 0; i < MAX_TUGS; i++) {
      ti[i] = i;
      tph[i] = r();
      tp[i * 3] = 0.3 + r() * 0.5; // outward distance
      tp[i * 3 + 1] = (r() - 0.5) * 0.35; // angular offset
    }
    const tg = new BufferGeometry();
    tg.setAttribute("position", new Float32BufferAttribute(tp, 3));
    tg.setAttribute("aI", new Float32BufferAttribute(ti, 1));
    tg.setAttribute("aP", new Float32BufferAttribute(tph, 1));
    this.tugMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aI; attribute float aP; uniform float uCount, uFound;`,
      body: /* glsl */ `
        float f = mod(aI, max(uFound, 1.0));
        float a = f * ${GOLDEN.toFixed(6)};
        vis = (aI < uCount && uFound > 0.5) ? 1.0 : 0.0;
        float s = abs(fract(uTime * 0.07 + aP) * 2.0 - 1.0);
        s = s * s * (3.0 - 2.0 * s);
        float rr = ${FOUNDRY_R.toFixed(3)} + position.x * s;
        float aa = a + position.y * s * 0.35;
        pos = vec3(cos(aa) * rr, 0.0, sin(aa) * rr);
      `,
      uniforms: { uCount: { value: 0 }, uFound: { value: 0 } },
    });
    const tugs = new Points(tg, this.tugMat);
    tugs.frustumCulled = false;
    this.scene.add(tugs);

    // first sails: spiral from the foundries towards the sun
    const sp = new Float32Array(MAX_SAILS * 3), si = new Float32Array(MAX_SAILS);
    for (let i = 0; i < MAX_SAILS; i++) {
      si[i] = i;
      sp[i * 3] = r();
      sp[i * 3 + 1] = r();
    }
    const sg = new BufferGeometry();
    sg.setAttribute("position", new Float32BufferAttribute(sp, 3));
    sg.setAttribute("aI", new Float32BufferAttribute(si, 1));
    this.sailMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aI; uniform float uCount, uFound;`,
      body: /* glsl */ `
        vis = (aI < uCount) ? 1.0 : 0.0;
        float s = fract(uTime * 0.018 + position.x);
        float a0 = floor(position.y * max(uFound, 1.0)) * ${GOLDEN.toFixed(6)};
        float rr = mix(${FOUNDRY_R.toFixed(3)}, 0.42, s);
        float a = a0 + s * 2.2;
        pos = vec3(cos(a) * rr, 0.0, sin(a) * rr);
      `,
      uniforms: { uCount: { value: 0 }, uFound: { value: 1 } },
    });
    const sails = new Points(sg, this.sailMat);
    sails.frustumCulled = false;
    this.scene.add(sails);

    this.addFlash(["foundr"], [this.foundryMat]);
    this.addFlash(["tug"], [this.tugMat]);
    this.addFlash(["miner", "mining"], [this.beltMat]);
  }

  sunDisc(): Disc | null {
    return this.star.body.disc();
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    const base = starStyle(v.star);
    if (this.star.style.coarse !== base.coarse || this.lastLook !== v.star) {
      this.lastLook = v.star;
      this.star.applyStyle({ ...base, radius: 0.26 * Math.sqrt(base.radius), corona: base.corona + 0.13, fall: 1.7 });
    }
    PLANETS.forEach((p, i) => {
      const a = 1.1 + i * 1.7 + t * p.speed;
      this.planets[i].mesh.position.set(Math.cos(a) * p.r, 0, -Math.sin(a) * p.r);
    });
    const e = this.planets[2].mesh.position;
    const ma = t * 0.3;
    this.moonDot.position.set(e.x + Math.cos(ma) * 0.13, 0, e.z + Math.sin(ma) * 0.13);
    this.scene.updateMatrixWorld(true);
    this.star.update(ctx, 0, false);
    const sunW = this.star.body.world;
    // star 3 has no planets: the belt itself is the source and thins out
    const noPlanets = v.star === 3;
    this.planets.forEach((b, i) => {
      b.mesh.visible = !noPlanets || i === 2;
      b.update(ctx, sunW);
    });
    this.beltMat.uniforms.uUsed.value = v.star === 3 ? Math.min(0.92, v.sourceUsed) : 0;
    const nf = Math.min(MAX_FOUNDRIES, Math.max(0, Math.floor(v.foundries)));
    this.foundryMat.uniforms.uCount.value = nf;
    this.tugMat.uniforms.uCount.value = Math.min(MAX_TUGS, Math.max(0, v.tugs));
    this.tugMat.uniforms.uFound.value = nf;
    this.sailMat.uniforms.uCount.value = v.sailArea > 0 ? Math.min(MAX_SAILS, Math.round(Math.log10(v.sailArea + 1) * 9)) : 0;
    this.sailMat.uniforms.uFound.value = Math.max(1, nf);
    this.applyFlashes(t);
  }
  private lastLook = 0;
  private ghost: Rect | null = null;

  override focusPx(ctx: FrameCtx): Rect | null {
    return projectRect(boxCorners(-FOUNDRY_R, FOUNDRY_R, -0.1, 0.15, -FOUNDRY_R, FOUNDRY_R), this.scene, ctx.camera, ctx.res);
  }

  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const f = ctx.field;
    const t = ctx.t;
    this.bg.size(ctx.res.x, ctx.res.y);
    this.fg.size(ctx.res.x, ctx.res.y);
    // Earth as a point with its light display, drawn every frame (it moves)
    const ep = toPx(this.planets[2].mesh.position, ctx.camera, ctx.res);
    const ex = ep.x, ey = ctx.res.y - ep.y;
    const ghost = v.ghost ?? null;
    const key = [f.x, f.y, f.w, f.h, ghost, Math.round((v.ghostFill ?? 0) * 40), ghost ? Math.floor(t * 4) % 4 : 0].join(",");
    if (key !== this.bg.key) {
      this.bg.key = key;
      this.bg.buf.clear();
      this.ghost = ghost ? ghostRect(f, ghost, 0.86, 0.5) : null;
      if (ghost && this.ghost) paintGhost(this.bg.buf, ghost, this.ghost, v.ghostFill ?? 0, t);
      probePixel(this.bg);
      this.bg.commit();
    }
    const b = this.fg.buf;
    b.clear();
    paintEarthMarker(b, ex, ey, v.earthLights ?? 0.3);
    ctx.stats.earth = { cx: ex + 0.5, cy: ey + 0.5, r: 2.5 };
    const hl = v.highlight ?? null;
    if (hl === "ghost" && this.ghost) paintBrackets(b, this.ghost, t, v.reducedMotion);
    this.fg.commit();
  }
}
