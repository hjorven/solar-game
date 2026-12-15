// Board 5: Mercury orbit. Star in the middle, 11 tilted point rings, ring 12 as a rastered shell,
// Mercury (or belt / gas giants) as the material source. Star looks 1..7 per design 3.6.
import { BufferGeometry, Float32BufferAttribute, Mesh, Object3D, Points, ShaderMaterial, Vector3 } from "three";
import type { SceneEvent, StarLook } from "../types.ts";
import { DETAIL, pointsMaterial, shellMaterial, type Globals } from "../shaders/materials.ts";
import { Board, Body, clamp, dottedOrbit, probePixel, radiusPx, rng, Star, starField, starStyle, toPx, type Disc, type FrameCtx } from "./common.ts";
import { earthPlaceCut, paintBrackets, paintEarthMarker } from "../paint/boards.ts";
import { paintEarth } from "../paint/earth.ts";
import type { Rect } from "../paint/pixbuf.ts";
import { RingSet } from "./swarm.ts";

interface Layout {
  ringR0: number;
  ringDR: number;
  srcOrbit: number; // Mercury / belt / giants orbit radius
  fit: number;
  binarySep: number;
}

function layout(look: StarLook, starR: number): Layout {
  switch (look) {
    case 4: return { ringR0: 1.35, ringDR: 0.03, srcOrbit: 4.1, fit: 4.3, binarySep: 2.7 };
    case 5: return { ringR0: 3.2, ringDR: 0.07, srcOrbit: 4.6, fit: 4.9, binarySep: 0 };
    default: {
      const r0 = Math.max(1.6, starR * 1.55);
      const src = Math.max(3.0, r0 * 1.6);
      return { ringR0: r0, ringDR: 0.045 * r0, srcOrbit: src, fit: src + 0.35, binarySep: 0 };
    }
  }
}

export class SunBoard extends Board {
  readonly phase = 5 as const;
  private look: StarLook = 1;
  private lay!: Layout;
  private star: Star;
  private shell: Mesh;
  private shellMat: ShaderMaterial;
  private rings: RingSet;
  private sys = new Object3D(); // binary barycentre frame
  private starPivot = new Object3D();
  private compPivot = new Object3D();
  private comp: Star;
  private compRings: RingSet;
  private srcOrbitPts: Points;
  private mercury: Body;
  private mercPivot = new Object3D();
  private factories: Points;
  private factMat: ShaderMaterial;
  private stream: Points;
  private streamMat: ShaderMaterial;
  private belt: Points;
  private beltMat: ShaderMaterial;
  private giants: Body[] = [];
  private decay: Points;
  private factFlick = -10;

  private budget: number;
  private minDim: number;

  constructor(g: Globals, maxPoints: number, minDim: number) {
    super(g);
    this.budget = maxPoints;
    this.minDim = minDim;
    this.pitch = 0.36;
    this.yaw = 0.25;
    this.ax = 0.5;
    this.ay = 0.48;
    this.scene.add(starField(g, 400, 5200, 5));
    this.scene.add(this.sys);
    this.sys.add(this.starPivot, this.compPivot);

    this.star = new Star(g, starStyle(1));
    this.starPivot.add(this.star.group);
    this.shellMat = shellMaterial(g);
    this.shell = new Mesh(this.star.body.mesh.geometry, this.shellMat);
    this.shell.renderOrder = 2;
    this.starPivot.add(this.shell);
    this.rings = new RingSet(g, 1.7, 0.05, 200, 7);
    this.starPivot.add(this.rings.points);

    this.comp = new Star(g, { radius: 0.36, gain: 0.0, corona: 0, fall: 3, turb: 0, coarse: 1, pulse: 0 }, true);
    this.comp.body.mat.uniforms.uRim.value = 1;
    this.compPivot.add(this.comp.group);
    this.compRings = new RingSet(g, 0.7, 0.02, 100, 11);
    this.compPivot.add(this.compRings.points);

    // source orbit + Mercury
    this.srcOrbitPts = dottedOrbit(g, 1, 260);
    this.srcOrbitPts.rotation.x = 0.12;
    this.scene.add(this.srcOrbitPts);
    this.mercury = new Body(g, 0.2, { mode: "hatch", detail: DETAIL.mercury, idx: 1, rim: true, gain: 1.15, ambient: 0.1, seed: 4.2 });
    this.mercPivot.add(this.mercury.mesh);
    this.scene.add(this.mercPivot);

    // factories as point density on Mercury (visible hemisphere only)
    const NF = 260;
    const fp = new Float32Array(NF * 3), fi = new Float32Array(NF);
    const r = rng(77);
    for (let i = 0; i < NF; i++) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      fp.set([Math.cos(a) * s, u, Math.sin(a) * s], i * 3);
      fi[i] = i;
    }
    const fgeo = new BufferGeometry();
    fgeo.setAttribute("position", new Float32BufferAttribute(fp, 3));
    fgeo.setAttribute("aI", new Float32BufferAttribute(fi, 1));
    this.factMat = pointsMaterial(g, {
      depthTest: false,
      decl: /* glsl */ `attribute float aI; uniform float uCount, uR, uFlick;`,
      body: /* glsl */ `
        vec3 nv = normalize(normalMatrix * position);
        vis = (aI < uCount && nv.z > 0.15) ? 1.0 : 0.0;
        pos = position * uR;
        if (uFlick > 0.0 && uFlick < 0.6) idx = mod(aI + floor(uFlick * 12.0), 2.0) < 1.0 ? 2.0 : 0.0;
      `,
      uniforms: { uCount: { value: 0 }, uR: { value: 0.2 }, uFlick: { value: 0 } },
    });
    this.factories = new Points(fgeo, this.factMat);
    this.factories.frustumCulled = false;
    this.factories.renderOrder = 3;
    this.mercPivot.add(this.factories);

    // stream of new sails from the source to the growing ring
    const NS = 48;
    const sp = new Float32Array(NS * 3), st = new Float32Array(NS);
    for (let i = 0; i < NS; i++) st[i] = i / NS;
    const sgeo = new BufferGeometry();
    sgeo.setAttribute("position", new Float32BufferAttribute(sp, 3));
    sgeo.setAttribute("aT", new Float32BufferAttribute(st, 1));
    this.streamMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aT; uniform vec3 uA, uB, uC; uniform float uOn;`,
      body: /* glsl */ `
        float s = fract(aT + uTime * 0.05);
        vis = uOn > 0.5 && mod(floor(aT * 48.0), 2.0) < 1.0 ? 1.0 : 0.0;
        pos = mix(mix(uA, uB, s), mix(uB, uC, s), s);
      `,
      uniforms: { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uC: { value: new Vector3() }, uOn: { value: 0 } },
    });
    this.stream = new Points(sgeo, this.streamMat);
    this.stream.frustumCulled = false;
    this.scene.add(this.stream);

    // dense belt (orange dwarf has no planet) - thins with sourceUsed
    const NB = 2600;
    const bp = new Float32Array(NB * 3), bh = new Float32Array(NB);
    for (let i = 0; i < NB; i++) {
      const a = r() * Math.PI * 2, rr = 1 + (r() + r() - 1) * 0.07;
      bp.set([Math.cos(a) * rr, (r() - 0.5) * 0.04, Math.sin(a) * rr], i * 3);
      bh[i] = r();
    }
    const bgeo = new BufferGeometry();
    bgeo.setAttribute("position", new Float32BufferAttribute(bp, 3));
    bgeo.setAttribute("aH", new Float32BufferAttribute(bh, 1));
    this.beltMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aH; uniform float uUsed, uScale;`,
      body: /* glsl */ `
        vis = aH > uUsed ? 1.0 : 0.0;
        float a = uTime * 0.01 / length(position.xz);
        pos = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a)) * uScale;
      `,
      uniforms: { uUsed: { value: 0 }, uScale: { value: 3 } },
    });
    this.belt = new Points(bgeo, this.beltMat);
    this.belt.frustumCulled = false;
    this.belt.rotation.x = 0.08;
    this.scene.add(this.belt);

    // red giant: gas giants and a rising thread of material
    for (let i = 0; i < 2; i++) {
      const b = new Body(g, i ? 0.24 : 0.36, { mode: "hatch", detail: DETAIL.gas, idx: 1, rim: true, gain: 1.1, ambient: 0.1, seed: 1.3 + i });
      this.giants.push(b);
      this.scene.add(b.mesh);
    }

    // blue giant: decaying factories, short blinking pixels near the source
    const ND = 60;
    const dp = new Float32Array(ND * 3), dh = new Float32Array(ND);
    for (let i = 0; i < ND; i++) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), rr = 1.3 + r() * 1.5;
      dp.set([Math.cos(a) * s * rr, u * rr, Math.sin(a) * s * rr], i * 3);
      dh[i] = r();
    }
    const dgeo = new BufferGeometry();
    dgeo.setAttribute("position", new Float32BufferAttribute(dp, 3));
    dgeo.setAttribute("aH", new Float32BufferAttribute(dh, 1));
    this.decay = new Points(
      dgeo,
      pointsMaterial(g, {
        decl: /* glsl */ `attribute float aH; uniform float uR;`,
        body: /* glsl */ `
          float ph = fract(uTime * 0.23 + aH * 7.0);
          vis = ph < 0.12 ? 1.0 : 0.0;
          idx = ph < 0.04 ? 2.0 : 1.0;
          pos = position * uR;
        `,
        uniforms: { uR: { value: 0.2 } },
      }),
    );
    this.decay.frustumCulled = false;
    this.mercPivot.add(this.decay);

    this.addFlash(["foundr", "factor", "replic", "miner", "mining"], [this.factMat]);
    this.addFlash(["calib"], [this.rings.mat, this.compRings.mat]);
    this.setLook(1);
  }

  private setLook(look: StarLook): void {
    this.look = look;
    const st = starStyle(look);
    this.star.applyStyle(st);
    this.lay = layout(look, st.radius);
    this.fit = this.lay.fit;
    this.rings.setRadii(this.lay.ringR0, this.lay.ringDR);
    if (look === 4) {
      // big star at -sep*0.35, companion at +sep*0.65 around the barycentre
      this.starPivot.position.set(-this.lay.binarySep * 0.35, 0, 0);
      this.compPivot.position.set(this.lay.binarySep * 0.65, 0, 0);
      this.compRings.setRadii(0.62, 0.016);
    } else {
      this.starPivot.position.set(0, 0, 0);
    }
    this.compPivot.visible = look === 4;
    const hasMerc = look !== 3 && look !== 7;
    this.mercPivot.visible = hasMerc;
    this.belt.visible = look === 3;
    for (const gb of this.giants) gb.mesh.visible = look === 7;
    this.srcOrbitPts.scale.setScalar(this.lay.srcOrbit);
    this.beltMat.uniforms.uScale.value = this.lay.srcOrbit;
    (this.decay.material as ShaderMaterial).visible = look === 6;
    this.rebuildRings();
  }

  override resize(maxPoints: number, minDim: number): void {
    this.budget = maxPoints;
    this.minDim = minDim;
    this.rebuildRings();
  }

  private rebuildRings(): void {
    const ringPx = (this.lay.ringR0 / this.fit) * (this.minDim / 2) * 1.3;
    const split = this.look === 4 ? 0.6 : 1;
    this.rings.resize(RingSet.perRing(this.budget * split, ringPx));
    const compPx = (0.7 / this.fit) * (this.minDim / 2) * 1.3;
    this.compRings.resize(RingSet.perRing(this.budget * 0.4, compPx));
  }

  sunDisc(): Disc | null {
    return this.star.body.disc();
  }

  override event(e: SceneEvent, t: number): void {
    if (e.type === "ringClosed") (e.companion ? this.compRings : this.rings).run(e.ring, t);
    if (e.type === "factoryMilestone") this.factFlick = t;
  }

  /** Earth: outside the source orbit, inside the frame (plan 2.5: point with light display) */
  private earthPos(t: number, out = new Vector3()): Vector3 {
    const r = this.lay.srcOrbit + 0.12;
    const a = 2.35 + t * 0.004;
    return out.set(Math.cos(a) * r, 0, -Math.sin(a) * r).applyAxisAngle(new Vector3(1, 0, 0), 0.12);
  }
  private earthW = new Vector3();

  override layout(ctx: FrameCtx): void {
    const v = ctx.view;
    if (v.star !== this.look) this.setLook(v.star);
    this.earthPos(ctx.t, this.earthW);
    const ct = v.creditsT;
    if (ct != null) {
      // credits: the camera flies from the star to Earth in about 20 s (plan 4.5.10)
      const k = clamp(ct / 20, 0, 1);
      const e = k * k * (3 - 2 * k);
      this.target.set(0, 0, 0).lerp(this.earthW, e);
      this.fit = Math.exp(Math.log(this.lay.fit) * (1 - e) + Math.log(0.05) * e);
      this.ay = 0.48 + 0.02 * e;
    } else {
      this.target.set(0, 0, 0);
      this.fit = this.lay.fit;
      this.ay = 0.48;
    }
  }

  private earthRect: Rect | null = null;
  override focusPx(ctx: FrameCtx): Rect | null {
    if (ctx.view.creditsT != null) return this.earthRect;
    const d = this.star.body.disc();
    const R = (d.r * this.rings.outer()) / this.star.style.radius;
    const h = ctx.res.y;
    return { x: d.x - R, y: h - d.y - R * 0.7, w: 2 * R, h: 1.4 * R };
  }

  override paint(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    this.bg.size(ctx.res.x, ctx.res.y);
    this.fg.size(ctx.res.x, ctx.res.y);
    if (this.bg.key !== "probe") {
      this.bg.buf.clear();
      probePixel(this.bg);
      this.bg.key = "probe";
      this.bg.commit();
    }
    const p = toPx(this.earthW, ctx.camera, ctx.res);
    const ex = p.x, ey = ctx.res.y - p.y;
    const b = this.fg.buf;
    b.clear();
    const credits = v.creditsT != null;
    const rE = radiusPx(this.earthW, 0.02, ctx.camera, ctx.res);
    if (credits && rE > 4) {
      const o = earthPlaceCut(ctx.field);
      paintEarth(b, ex, ey, rE, { lat0: o.lat0, lon0: o.lon0, sun: [0.86, 0.1, -0.3], lights: 1, cloud: 0, detail: rE > 12 }, { x: 0, y: 0, w: b.w, h: b.h });
      ctx.stats.earth = { cx: ex, cy: ey, r: rE };
      this.earthRect = { x: ex - rE, y: ey - rE, w: 2 * rE, h: 2 * rE };
    } else {
      this.earthRect = { x: ex - 3, y: ey - 3, w: 6, h: 6 };
      paintEarthMarker(b, ex, ey, credits ? 1 : (v.earthLights ?? 0.3), v.done && !credits);
      ctx.stats.earth = { cx: ex + 0.5, cy: ey + 0.5, r: 2.5 };
    }
    if ((v.highlight ?? null) === "panel") {
      const r = this.focusPx(ctx);
      if (r) paintBrackets(b, r, t, v.reducedMotion);
    }
    this.fg.commit();
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    if (v.star !== this.look) this.setLook(v.star);
    const lay = this.lay;
    // binary: slow mutual orbit
    this.sys.rotation.y = this.look === 4 ? t * 0.02 : 0;
    this.sys.updateMatrixWorld(true);

    const cov = clamp(v.swarm.coverage, 0, 1);
    const shellOn = (v.finalAct || cov > 0) && !v.done;
    this.star.update(ctx, v.finalAct || v.done ? cov : 0, v.done);
    this.shell.visible = shellOn;
    if (shellOn) {
      const rs = this.star.style.radius * 1.32;
      this.shell.scale.setScalar(rs * 1.04);
      const su = this.shellMat.uniforms;
      su.uCenter.value.copy(this.star.body.px);
      su.uRadius.value = (this.star.body.rPx * rs) / this.star.style.radius;
      su.uCov.value = cov;
      // the last gap points at Earth
      const sp = this.star.body.px;
      const ep = toPx(this.earthW, ctx.camera, ctx.res);
      const dx = ep.x - sp.x, dy = ep.y - sp.y, dl = Math.hypot(dx, dy) || 1;
      su.uGapDir.value.set(dx / dl, dy / dl);
      su.uGap.value = v.finalAct ? Math.cos(0.5) : 0;
    }
    this.rings.update(v.swarm, t, v.finalAct || v.done);

    if (this.look === 4) {
      this.comp.update(ctx, 0, false);
      if (v.companion) this.compRings.update(v.companion, t, v.finalAct || v.done);
      this.compRings.points.visible = !!v.companion;
    }

    // source
    const light = this.star.body.world;
    const used = clamp(v.sourceUsed, 0, 1);
    const ang = -0.45 + t * 0.012;
    const orb = lay.srcOrbit;
    const mpos = new Vector3(Math.cos(ang) * orb, 0, -Math.sin(ang) * orb).applyAxisAngle(new Vector3(1, 0, 0), 0.12);
    if (this.mercPivot.visible) {
      this.mercPivot.position.copy(mpos);
      const mr = 0.2 * Math.cbrt(Math.max(0.0, 1 - used)) * (this.look === 5 ? 1.2 : 1);
      this.mercury.setRadius(Math.max(0.05, mr));
      this.mercPivot.updateMatrixWorld(true);
      const scar = Math.min(0.8, used * 4);
      this.mercury.mat.uniforms.uScar.value = scar <= 0 ? -1 : 0.22 + scar * 0.5;
      this.mercury.update(ctx, light);
      const fu = this.factMat.uniforms;
      fu.uR.value = mr * 1.0;
      fu.uCount.value = v.factories > 0 ? clamp(Math.log10(v.factories + 1) * 38, 1, 260) : 0;
      fu.uFlick.value = ctx.reduced ? 0 : t - this.factFlick;
      (this.decay.material as ShaderMaterial).uniforms.uR.value = mr;
    }
    if (this.look === 3) this.beltMat.uniforms.uUsed.value = used * 0.92;
    if (this.look === 7) {
      for (let i = 0; i < 2; i++) {
        const gb = this.giants[i];
        const a = ang * (i ? 0.7 : 1) + i * 2.4;
        const rr = orb * (i ? 1.08 : 0.95);
        gb.mesh.position.set(Math.cos(a) * rr, 0, -Math.sin(a) * rr);
        gb.setRadius((i ? 0.24 : 0.36) * Math.cbrt(Math.max(0.05, 1 - used)));
        gb.mesh.updateMatrixWorld(true);
        gb.update(ctx, light);
      }
    }

    // stream from source to the current ring
    const su = this.streamMat.uniforms;
    const ringK = Math.min(v.swarm.closed, 10);
    const streamOn = !v.done && !v.finalAct && v.swarm.closed < 11 && (v.factories > 0 || v.sailArea > 0);
    su.uOn.value = streamOn ? 1 : 0;
    if (streamOn) {
      const src = this.look === 7 ? this.giants[0].mesh.position : this.look === 3 ? new Vector3(Math.cos(ang) * orb, 0, -Math.sin(ang) * orb) : mpos;
      const tilt = v.swarm.tilts[ringK] ?? 0.3;
      const end = this.rings.pointOn(ringK, Math.max(0, v.swarm.fill), t, tilt).add(this.starPivot.getWorldPosition(new Vector3()));
      (su.uA.value as Vector3).copy(src);
      (su.uC.value as Vector3).copy(end);
      (su.uB.value as Vector3).copy(src).add(end).multiplyScalar(0.5).add(new Vector3(0, orb * 0.18, 0));
    }
    this.applyFlashes(t);
  }

  override dispose(): void {
    this.rings.dispose();
    this.compRings.dispose();
    super.dispose();
  }
}
