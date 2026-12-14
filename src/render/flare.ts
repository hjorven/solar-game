// Solar flare: an arc of accent pixels rising out of the star (or out of the screen corner on
// boards without a star). Drawn in an orthographic overlay in board pixels, shape in the shader.
import { BufferGeometry, Float32BufferAttribute, OrthographicCamera, Points, Scene, type ShaderMaterial } from "three";
import { pointsMaterial, type Globals } from "./shaders/materials.ts";
import type { Disc } from "./tafeln/common.ts";

export interface ArcParams {
  cx: number;
  cy: number;
  r: number;
  a0: number;
  span: number;
  h: number;
}

export class Flare {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(0, 1, 1, 0, -10, 10);
  private mat: ShaderMaterial;
  private pts: Points;
  arc: ArcParams | null = null;
  private start = -1;

  constructor(g: Globals) {
    const N = 900;
    const t = new Float32Array(N * 3), j = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
      t[i * 3 + k] = i / (N - 1);
      j[i * 3 + k] = k - 1;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(N * 9), 3));
    geo.setAttribute("aT", new Float32BufferAttribute(t, 1));
    geo.setAttribute("aJ", new Float32BufferAttribute(j, 1));
    this.mat = pointsMaterial(g, {
      idx: 2,
      depthTest: false,
      decl: /* glsl */ `attribute float aT; attribute float aJ; uniform vec2 uC; uniform float uR, uA0, uSpan, uH, uRise;`,
      body: /* glsl */ `
        float s = aT * uRise;
        float a = uA0 + aT * uSpan;
        float lift = sin(aT * 3.14159265);
        float rr = uR * (1.0 + lift * uH) + aJ * (0.6 + lift * 0.8);
        // shimmer: a few pixels drop out, slowly changing
        float sh = fract(sin(aT * 913.0 + floor(uTime * 6.0) * 17.0) * 4375.5);
        vis = (aT <= uRise && sh > 0.12 && rr > uR) ? 1.0 : 0.0;
        if (abs(aJ) > 0.5 && sh < 0.4) vis = 0.0;
        pos = vec3(uC + vec2(cos(a), sin(a)) * rr, 0.0);
      `,
      uniforms: {
        uC: { value: [0, 0] },
        uR: { value: 10 },
        uA0: { value: 1.3 },
        uSpan: { value: 1 },
        uH: { value: 0.5 },
        uRise: { value: 1 },
      },
    });
    this.pts = new Points(geo, this.mat);
    this.pts.frustumCulled = false;
    this.scene.add(this.pts);
  }

  resize(w: number, h: number): void {
    this.camera.left = 0;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.bottom = 0;
    this.camera.updateProjectionMatrix();
  }

  /** returns true if the flare should be drawn this frame */
  update(on: boolean, disc: Disc | null, w: number, h: number, t: number, bigger: boolean, reduced: boolean): boolean {
    if (!on) {
      this.start = -1;
      this.arc = null;
      return false;
    }
    if (this.start < 0) this.start = t;
    const m = Math.min(w, h);
    let arc: ArcParams;
    const inView = disc && disc.x > -disc.r && disc.x < w + disc.r && disc.y > -disc.r && disc.y < h + disc.r;
    if (disc && inView) {
      const r = Math.max(disc.r, m * 0.05);
      arc = { cx: disc.x, cy: disc.y, r, a0: 1.05, span: 1.0, h: bigger ? 0.95 : 0.6 };
    } else {
      const r = m * 0.32;
      arc = { cx: w + r * 0.35, cy: h + r * 0.35, r, a0: Math.PI + 0.2, span: 1.15, h: bigger ? 0.7 : 0.45 };
    }
    this.arc = arc;
    const u = this.mat.uniforms;
    u.uC.value = [arc.cx, arc.cy];
    u.uR.value = arc.r;
    u.uA0.value = arc.a0;
    u.uSpan.value = arc.span;
    u.uH.value = arc.h;
    u.uRise.value = reduced ? 1 : Math.min(1, (t - this.start) / 1.2);
    return true;
  }

  /** distance (board px) from point to the arc, Infinity if no flare */
  distance(x: number, y: number): number {
    const a = this.arc;
    if (!a) return Infinity;
    let best = Infinity;
    for (let i = 0; i <= 24; i++) {
      const s = i / 24;
      const ang = a.a0 + s * a.span;
      const rr = a.r * (1 + Math.sin(s * Math.PI) * a.h);
      const px = a.cx + Math.cos(ang) * rr, py = a.cy + Math.sin(ang) * rr;
      best = Math.min(best, Math.hypot(px - x, py - y));
    }
    return best;
  }

  dispose(): void {
    this.pts.geometry.dispose();
    this.mat.dispose();
  }
}
