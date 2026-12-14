// Board 3: Earth and Moon. Moon orbit dotted, station orbit around Earth, rovers on the Moon
// (up to 40), mass-driver packets in an arc Moon -> station (rate from massRate, max 3/s),
// lunar plants as accent lights on the night side.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, Object3D, Points, Vector3 } from "three";
import { DETAIL, flatMaterial, pointsMaterial, type Globals } from "../shaders/materials.ts";
import { Board, Body, dottedOrbit, rng, starField, toPx, type FrameCtx } from "./common.ts";

const EARTH_X = -1.35;
const MOON_ORBIT = 3.05;
const ST_ORBIT = 1.38;
const SLOTS = 9; // packets in flight at most (3/s * 3 s)
const FLIGHT = 3; // seconds per packet

export class MoonBoard extends Board {
  readonly phase = 3 as const;
  private earth: Body;
  private moon: Body;
  private moonPivot = new Object3D();
  private station = new Object3D();
  private stMat;
  private rovers: Points;
  private roverMat;
  private plants: Points;
  private plantMat;
  private packets: Points;
  private packMat;
  private track: Points;
  private trackMat;
  private light = new Vector3(-0.85, 0.28, 0.45).normalize();
  private sys = new Object3D();

  constructor(g: Globals) {
    super(g);
    this.fit = 2.45;
    this.pitch = 0.26;
    this.yaw = 0.05;
    this.target.set(0.25, 0, 0);
    this.scene.add(starField(g, 400, 5200, 3));
    this.sys.position.set(EARTH_X, 0, 0);
    this.scene.add(this.sys);

    this.earth = new Body(g, 1, { mode: "hatch", detail: DETAIL.earth, idx: 1, rim: true, gain: 1.12, ambient: 0.1, seed: 2.0 }, 64);
    this.earth.mesh.rotation.set(0.3, 1.2, 0.15);
    this.sys.add(this.earth.mesh);
    const mo = dottedOrbit(g, MOON_ORBIT, 560);
    mo.rotation.x = 0.06;
    this.sys.add(mo);
    const so = dottedOrbit(g, ST_ORBIT, 170);
    so.rotation.x = 0.5;
    this.sys.add(so);

    this.moonPivot.rotation.x = 0.06;
    this.sys.add(this.moonPivot);
    this.moon = new Body(g, 0.3, { mode: "bayer", detail: DETAIL.moon, idx: 1, rim: true, gain: 1.15, ambient: 0, seed: 6.0 });
    this.moonPivot.add(this.moon.mesh);

    // station (tiny box with wings)
    this.stMat = flatMaterial(g, { level: 1.0, ambient: 0.5 });
    const core = new Mesh(new BoxGeometry(0.09, 0.035, 0.035), this.stMat);
    const wing = new Mesh(new BoxGeometry(0.02, 0.01, 0.13), this.stMat);
    this.station.add(core, wing);
    const stPivot = new Object3D();
    stPivot.rotation.x = 0.5;
    stPivot.add(this.station);
    this.sys.add(stPivot);

    const r = rng(33);
    // rovers on the moon surface (unit sphere, scaled in shader), moving along their latitude
    const NR = 40;
    const rp = new Float32Array(NR * 3), rs = new Float32Array(NR), ri = new Float32Array(NR);
    for (let i = 0; i < NR; i++) {
      rp.set([(r() - 0.5) * 1.6, r() * Math.PI * 2, 0], i * 3); // lat, lon
      rs[i] = (0.05 + r() * 0.08) * (r() < 0.5 ? -1 : 1);
      ri[i] = i;
    }
    const rg = new BufferGeometry();
    rg.setAttribute("position", new Float32BufferAttribute(rp, 3));
    rg.setAttribute("aS", new Float32BufferAttribute(rs, 1));
    rg.setAttribute("aI", new Float32BufferAttribute(ri, 1));
    this.roverMat = pointsMaterial(g, {
      depthTest: false,
      decl: /* glsl */ `attribute float aS; attribute float aI; uniform float uCount, uR; uniform vec3 uL;`,
      body: /* glsl */ `
        float lat = position.x, lon = position.y + uTime * aS;
        vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
        vec3 nv = normalize(normalMatrix * d);
        vis = (aI < uCount && nv.z > 0.2) ? 1.0 : 0.0;
        idx = dot(d, uL) > 0.05 ? 0.0 : 1.0; // dark dot on the lit side, ink on the night side
        pos = d * uR;
      `,
      uniforms: { uCount: { value: 0 }, uR: { value: 0.3 }, uL: { value: this.light } },
    });
    this.rovers = new Points(rg, this.roverMat);
    this.rovers.frustumCulled = false;
    this.rovers.renderOrder = 3;
    this.moonPivot.add(this.rovers);

    // lunar plants: accent points on the night side (relative to the fixed light)
    const NP = 30;
    const pp: number[] = [], pi: number[] = [];
    while (pi.length < NP) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const d = new Vector3(Math.cos(a) * s, u * 0.8, Math.sin(a) * s).normalize();
      if (d.dot(this.light) > -0.25) continue;
      pp.push(d.x, d.y, d.z);
      pi.push(pi.length);
    }
    const pg = new BufferGeometry();
    pg.setAttribute("position", new Float32BufferAttribute(pp, 3));
    pg.setAttribute("aI", new Float32BufferAttribute(pi, 1));
    this.plantMat = pointsMaterial(g, {
      idx: 2,
      depthTest: false,
      decl: /* glsl */ `attribute float aI; uniform float uCount, uR;`,
      body: /* glsl */ `
        vec3 nv = normalize(normalMatrix * position);
        vis = (aI < uCount && nv.z > 0.15) ? 1.0 : 0.0;
        pos = position * uR;
      `,
      uniforms: { uCount: { value: 0 }, uR: { value: 0.3 } },
    });
    this.plants = new Points(pg, this.plantMat);
    this.plants.frustumCulled = false;
    this.plants.renderOrder = 3;
    this.moonPivot.add(this.plants);

    // mass driver: packets on a quadratic Bezier Moon -> station, positions in the shader
    const kg = new BufferGeometry();
    kg.setAttribute("position", new Float32BufferAttribute(new Float32Array(SLOTS * 3), 3));
    kg.setAttribute("aI", new Float32BufferAttribute(Array.from({ length: SLOTS }, (_, i) => i), 1));
    const bez = /* glsl */ `uniform vec3 uA, uB, uC; vec3 bez(float s) { return mix(mix(uA, uB, s), mix(uB, uC, s), s); }`;
    this.packMat = pointsMaterial(g, {
      size: 2,
      decl: /* glsl */ `attribute float aI; uniform float uN, uRate; ${bez}`,
      body: /* glsl */ `
        float s = fract((uTime * uRate - aI) / max(uN, 1.0));
        vis = aI < uN ? 1.0 : 0.0;
        pos = bez(s);
      `,
      uniforms: { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uC: { value: new Vector3() }, uN: { value: 0 }, uRate: { value: 0 } },
    });
    this.packets = new Points(kg, this.packMat);
    this.packets.frustumCulled = false;
    this.scene.add(this.packets);
    const NT = 34;
    const tg = new BufferGeometry();
    tg.setAttribute("position", new Float32BufferAttribute(new Float32Array(NT * 3), 3));
    tg.setAttribute("aT", new Float32BufferAttribute(Array.from({ length: NT }, (_, i) => i / (NT - 1)), 1));
    this.trackMat = pointsMaterial(g, {
      decl: /* glsl */ `attribute float aT; uniform float uOn; ${bez}`,
      body: /* glsl */ `vis = uOn; pos = bez(aT);`,
      uniforms: { uA: this.packMat.uniforms.uA, uB: this.packMat.uniforms.uB, uC: this.packMat.uniforms.uC, uOn: { value: 0 } },
    });
    this.track = new Points(tg, this.trackMat);
    this.track.frustumCulled = false;
    this.scene.add(this.track);

    this.addFlash(["rover"], [this.roverMat]);
    this.addFlash(["driver"], [this.packMat, this.trackMat]);
    this.addFlash(["plant"], [this.plantMat]);
    this.addFlash(["mirror", "module"], [this.stMat]);
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    const ma = 0.32 + t * 0.004; // slow moon orbit (about 26 min per turn)
    this.moon.mesh.position.set(Math.cos(ma) * MOON_ORBIT, 0, -Math.sin(ma) * MOON_ORBIT);
    this.rovers.position.copy(this.moon.mesh.position);
    this.plants.position.copy(this.moon.mesh.position);
    const sa = t * 0.05;
    this.station.position.set(Math.cos(sa) * ST_ORBIT, 0, -Math.sin(sa) * ST_ORBIT);
    this.station.rotation.y = sa;
    this.earth.mesh.rotation.y = 1.2 + t * 0.01;
    this.scene.updateMatrixWorld(true);

    this.earth.update(ctx, this.light, true);
    this.moon.update(ctx, this.light, true);
    const mr = this.moon.radius;
    this.roverMat.uniforms.uCount.value = Math.min(40, Math.max(0, v.rovers));
    this.roverMat.uniforms.uR.value = mr;
    this.plantMat.uniforms.uCount.value = Math.min(30, Math.max(0, v.plants));
    this.plantMat.uniforms.uR.value = mr;

    const stW = this.station.getWorldPosition(new Vector3());
    const c = toPx(stW, ctx.camera, ctx.res);
    this.stMat.uniforms.uCenter.value.copy(c);
    (this.stMat.uniforms.uLight.value as Vector3).copy(this.light).transformDirection(ctx.camera.matrixWorldInverse);

    // mass driver: launch from the moon's near side towards the station
    const moonW = this.moon.world;
    const A = moonW.clone().add(stW.clone().sub(moonW).normalize().multiplyScalar(mr * 1.05));
    const B = A.clone().add(stW).multiplyScalar(0.5).add(new Vector3(0, 0.95, 0));
    const pu = this.packMat.uniforms;
    (pu.uA.value as Vector3).copy(A);
    (pu.uB.value as Vector3).copy(B);
    (pu.uC.value as Vector3).copy(stW);
    const on = v.drivers > 0 && v.massRate > 0;
    const rate = on ? Math.min(3, 0.35 + Math.log10(1 + v.massRate) * 0.9) : 0;
    const n = on ? Math.max(1, Math.min(SLOTS, Math.round(rate * FLIGHT))) : 0;
    pu.uN.value = n;
    pu.uRate.value = n / FLIGHT;
    this.trackMat.uniforms.uOn.value = v.drivers > 0 ? 1 : 0;
    this.applyFlashes(t);
  }
}
