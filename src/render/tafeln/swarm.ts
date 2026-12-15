// Ring set of the swarm: 11 tilted rings of sail points + dashed preview of rings not yet begun.
// All motion and fill happen in the vertex shader; the CPU only sets uniforms.
import { BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, Vector3 } from "three";
import type { SwarmView } from "../types.ts";
import { pointsMaterial, type Globals } from "../shaders/materials.ts";
import { rng } from "./common.ts";

export const RINGS = 11; // rings 1..11 are point rings, ring 12 is the shell

export class RingSet {
  readonly points: Points;
  readonly mat: ShaderMaterial;
  private geo: BufferGeometry;
  r0: number;
  dr: number;
  private readonly nodes: number[];
  private runUntil = -1;
  private runStart = 0;
  private runRing = -1;
  private seed: number;

  /** points per ring: about one per pixel of circumference, never more than the quality budget */
  static perRing(maxPoints: number, ringPx: number): number {
    return Math.max(60, Math.min(Math.floor(maxPoints / RINGS), Math.round(2 * Math.PI * ringPx * 1.15)));
  }

  constructor(g: Globals, r0: number, dr: number, maxPoints: number, seed = 7) {
    this.r0 = r0;
    this.dr = dr;
    this.seed = seed;
    this.nodes = Array.from({ length: 12 }, (_, k) => k * 0.3 - 1.5 + seed * 0.05);
    this.mat = pointsMaterial(g, {
      decl: /* glsl */ `
        attribute float aRing; attribute float aAng; attribute float aJit; attribute float aDash;
        uniform float uTilt[12]; uniform float uNode[12];
        uniform float uClosed, uFill, uR0, uDR, uSpin, uBand, uRunRing, uRunPos, uShowDash;
      `,
      body: /* glsl */ `
        int k = int(aRing + 0.5);
        bool filled = aRing < uClosed - 0.5 || (abs(aRing - uClosed) < 0.5 && aAng < uFill);
        if (aDash > 0.5) vis = (!filled && uShowDash > 0.5) ? 1.0 : 0.0;
        else vis = filled ? 1.0 : 0.0;
        float a = -aAng * 6.2831853 - uTime * uSpin * (1.0 + aRing * 0.045);
        float r = (uR0 + uDR * aRing) * (1.0 + aJit * uBand);
        vec3 p = vec3(cos(a) * r, 0.0, sin(a) * r);
        float ct = cos(uTilt[k]), st = sin(uTilt[k]);
        p = vec3(p.x, -p.z * st, p.z * ct);
        float cn = cos(uNode[k]), sn = sin(uNode[k]);
        pos = vec3(p.x * cn + p.z * sn, p.y, -p.x * sn + p.z * cn);
        if (abs(aRing - uRunRing) < 0.5) {
          float d = fract(uRunPos - aAng);
          if (d < 0.09) { idx = 2.0; vis = 1.0; }
        }
      `,
      uniforms: {
        uTilt: { value: new Array(12).fill(0.3) },
        uNode: { value: this.nodes },
        uClosed: { value: 0 },
        uFill: { value: 0 },
        uR0: { value: r0 },
        uDR: { value: dr },
        uSpin: { value: 0.03 },
        uBand: { value: 0.012 },
        uRunRing: { value: -1 },
        uRunPos: { value: 0 },
        uShowDash: { value: 1 },
      },
    });
    this.geo = this.build(maxPoints);
    this.points = new Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  private build(maxPoints: number): BufferGeometry {
    const per = Math.max(60, Math.floor(maxPoints));
    const dashPer = 150;
    const n = RINGS * (per + dashPer);
    const ring = new Float32Array(n), ang = new Float32Array(n), jit = new Float32Array(n), dash = new Float32Array(n);
    const r = rng(this.seed * 7919 + 13);
    let i = 0;
    for (let k = 0; k < RINGS; k++) {
      for (let j = 0; j < per; j++, i++) {
        ring[i] = k;
        ang[i] = (j + r()) / per;
        // triangular distribution: dense centre line, a few strays
        jit[i] = (r() + r() - 1) * (r() < 0.05 ? 2.0 : 1);
      }
      for (let j = 0; j < dashPer * 3; j++) {
        if (j % 6 >= 2) continue;
        ring[i] = k;
        ang[i] = j / (dashPer * 3);
        jit[i] = 0;
        dash[i] = 1;
        i++;
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(i * 3), 3));
    geo.setAttribute("aRing", new Float32BufferAttribute(ring.subarray(0, i), 1));
    geo.setAttribute("aAng", new Float32BufferAttribute(ang.subarray(0, i), 1));
    geo.setAttribute("aJit", new Float32BufferAttribute(jit.subarray(0, i), 1));
    geo.setAttribute("aDash", new Float32BufferAttribute(dash.subarray(0, i), 1));
    return geo;
  }

  resize(maxPoints: number): void {
    const old = this.geo;
    this.geo = this.build(maxPoints);
    this.points.geometry = this.geo;
    old.dispose();
  }

  /** outer ring radius (world) */
  outer(): number {
    return this.r0 + this.dr * 11;
  }

  setRadii(r0: number, dr: number): void {
    this.r0 = r0;
    this.dr = dr;
    this.mat.uniforms.uR0.value = r0;
    this.mat.uniforms.uDR.value = dr;
  }

  update(s: SwarmView, t: number, finalAct: boolean): void {
    const u = this.mat.uniforms;
    const tilts = u.uTilt.value as number[];
    for (let k = 0; k < 12; k++) tilts[k] = s.tilts[k] ?? 0.2 + 0.07 * k;
    u.uClosed.value = Math.min(s.closed, RINGS);
    u.uFill.value = s.closed >= RINGS ? 0 : Math.max(0, Math.min(1, s.fill));
    u.uShowDash.value = finalAct ? 0 : 1;
    if (t < this.runUntil) {
      u.uRunRing.value = this.runRing;
      u.uRunPos.value = (t - this.runStart) / 1.2;
    } else u.uRunRing.value = -1;
  }

  /** light run once around ring (1-based ring number) */
  run(ring: number, t: number): void {
    if (ring < 1 || ring > RINGS) return;
    this.runRing = ring - 1;
    this.runStart = t;
    this.runUntil = t + 1.2;
  }

  /** world-local point on ring k (0-based) at slot angle f (0..1), same formula as the shader */
  pointOn(k: number, f: number, t: number, tilt: number, out = new Vector3()): Vector3 {
    const u = this.mat.uniforms;
    const a = -f * Math.PI * 2 - t * (u.uSpin.value as number) * (1 + k * 0.045);
    const r = this.r0 + this.dr * k;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const qy = -pz * st, qz = pz * ct;
    const n = this.nodes[k];
    const cn = Math.cos(n), sn = Math.sin(n);
    return out.set(px * cn + qz * sn, qy, -px * sn + qz * cn);
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
