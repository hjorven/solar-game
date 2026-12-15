// Material factories. Every material writes a colour index (see common.ts).
import { ShaderMaterial, Vector2, Vector3, DoubleSide, FrontSide } from "three";
import { GLOBAL_DECL, BAYER, NOISE, SNAP, OUT_IDX, CELL } from "./common.ts";

export interface Globals {
  uRes: { value: Vector2 };
  uAnchor: { value: number };
  uTime: { value: number };
  uBoost: { value: number };
}

export function makeGlobals(): Globals {
  return {
    uRes: { value: new Vector2(1, 1) },
    uAnchor: { value: 1 },
    uTime: { value: 0 },
    uBoost: { value: 0 },
  };
}

const FRAG_HEAD = GLOBAL_DECL + BAYER + NOISE + OUT_IDX + CELL;
const VERT_HEAD = GLOBAL_DECL + NOISE + SNAP;

// ---------------------------------------------------------------- spheres
export const DETAIL = { none: 0, earth: 1, moon: 2, mercury: 3, gas: 4, star: 9 } as const;

export interface SphereOpts {
  mode: "bayer" | "hatch";
  detail: number;
  idx: number; // colour index for lit pixels
  ambient?: number;
  gain?: number;
  rim?: boolean;
  seed?: number;
  coarse?: number;
}

export function sphereMaterial(g: Globals, o: SphereOpts): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...g,
      uCenter: { value: new Vector2() },
      uRadius: { value: 10 },
      uLight: { value: new Vector3(0, 0, 1) },
      uAmbient: { value: o.ambient ?? 0.03 },
      uGain: { value: o.gain ?? 1.05 },
      uIdx: { value: o.idx },
      uRim: { value: o.rim ? 1 : 0 },
      uDark: { value: 0 },
      uCoarse: { value: o.coarse ?? 1 },
      uFlash: { value: 0 },
      uScar: { value: 0 },
      uSeed: { value: o.seed ?? 0 },
      uMode: { value: o.mode === "hatch" ? 1 : 0 },
      uDetail: { value: o.detail },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      void main() {
        vObj = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      varying vec3 vObj;
      uniform vec2 uCenter; uniform float uRadius; uniform vec3 uLight;
      uniform float uAmbient, uGain, uIdx, uRim, uDark, uCoarse, uFlash, uScar, uSeed;
      uniform int uMode, uDetail;
      void main() {
        vec2 fc = floor(gl_FragCoord.xy);
        vec2 c = mix(uCenter, floor(uCenter) + 0.5, uAnchor);
        float R = max(1.0, floor(uRadius + 0.5));
        vec2 p = (fc + 0.5 - c) / R;
        float d2 = dot(p, p);
        if (d2 > 1.0) discard;
        float rpx = sqrt(d2) * R;
        if (uDark > 0.5) { outIdx(rpx > R - 1.0 ? 1.0 : 0.0); return; }
        vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d2)));
        vec3 o = normalize(vObj);
        vec2 cell = rasterCell(fc, uCenter);
        float lam = max(0.0, dot(n, uLight));
        float level;
        bool scar = false;
        if (uDetail == 9) {
          float gr = fbm(o * 6.0 + uSeed);
          level = uGain * (0.78 + 0.55 * (gr - 0.5)) * (0.68 + 0.32 * n.z) + uAmbient + uBoost * 0.15;
        } else {
          float m = 1.0;
          if (uDetail == 1) { float f = fbm(o * 1.7 + uSeed); m = f > 0.52 ? 1.0 : 0.5; }
          else if (uDetail == 2) { float f = fbm(o * 3.2 + uSeed); m = 0.62 + 0.55 * smoothstep(0.35, 0.65, f); }
          else if (uDetail == 3) {
            float f = fbm(o * 2.2 + uSeed);
            m = 0.75 + 0.4 * smoothstep(0.4, 0.6, fbm(o * 5.0 + 3.0));
            scar = f < uScar;
          }
          else if (uDetail == 4) { m = 0.72 + 0.32 * sin(o.y * 13.0 + fbm(o * 2.5 + uSeed) * 4.0); }
          level = uAmbient + uGain * lam * m;
        }
        vec2 tc = floor(cell / uCoarse);
        float th = uMode == 1 ? mod(tc.x + 2.0 * tc.y, 5.0) / 5.0 * 0.85 + 0.08 : bayer8(tc);
        float on = level > th ? 1.0 : 0.0;
        if (uRim > 0.5 && rpx > R - 1.0) on = lam > 0.06 ? 1.0 : (mod(fc.x + fc.y, 2.0) < 1.0 ? 1.0 : 0.0);
        if (scar) on = 0.0;
        outIdx(on * (uFlash > 0.5 ? 2.0 : uIdx));
      }`,
  });
}

// ---------------------------------------------------------------- corona (billboard)
export function coronaMaterial(g: Globals): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...g,
      uCenter: { value: new Vector2() },
      uRadius: { value: 10 },
      uLevel: { value: 0.42 },
      uFall: { value: 3.4 },
      uTurb: { value: 0 },
      uIdx: { value: 2 },
      uCoarse: { value: 1 },
      uBreath: { value: 1 },
    },
    depthWrite: false,
    vertexShader: /* glsl */ `
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      uniform vec2 uCenter; uniform float uRadius, uLevel, uFall, uTurb, uIdx, uCoarse, uBreath;
      void main() {
        vec2 fc = floor(gl_FragCoord.xy);
        vec2 c = mix(uCenter, floor(uCenter) + 0.5, uAnchor);
        float R = max(1.0, floor(uRadius + 0.5));
        vec2 v = fc + 0.5 - c;
        float d = length(v) / R;
        if (d < 1.0) discard;
        float ang = atan(v.y, v.x);
        float t = uTime;
        float streak = 0.75 + 0.25 * sin(ang * 9.0 + sin(ang * 3.0) * 2.0 + uTurb * sin(t * 0.7 + ang * 5.0));
        float br = 1.0 + 0.08 * sin(t * 6.2831853 * 0.1) * uBreath;
        float level = uLevel * exp(-(d - 1.0) * uFall) * streak * br * (1.0 + uBoost * 0.6);
        vec2 cell = floor(rasterCell(fc, uCenter) / uCoarse);
        if (level <= bayer8(cell)) discard;
        outIdx(uIdx);
      }`,
  });
}

// ---------------------------------------------------------------- shell (ring 12, final act)
export function shellMaterial(g: Globals): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...g,
      uCenter: { value: new Vector2() },
      uRadius: { value: 10 },
      uCov: { value: 0 },
      uGap: { value: 0 },
      uGapDir: { value: new Vector2(1, 0) },
    },
    depthWrite: false,
    side: FrontSide,
    vertexShader: /* glsl */ `
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      uniform vec2 uCenter; uniform float uRadius, uCov, uGap;
      uniform vec2 uGapDir;
      void main() {
        vec2 fc = floor(gl_FragCoord.xy);
        vec2 c = mix(uCenter, floor(uCenter) + 0.5, uAnchor);
        float R = max(1.0, floor(uRadius + 0.5));
        vec2 p = (fc + 0.5 - c) / R;
        float d2 = dot(p, p);
        if (d2 > 1.0) discard;
        float nz = sqrt(1.0 - d2);
        float dens = uCov * (0.5 + 0.45 * (1.0 - nz));
        if (sqrt(d2) * R > R - 1.0 && uCov > 0.02) dens = 1.0;
        // final act: one gap that follows the Earth (plan 4.5.9)
        if (uGap > 0.0 && dot(normalize(p + vec2(1e-5)), uGapDir) > uGap && d2 > 0.04) discard;
        vec2 cell = rasterCell(fc, uCenter);
        // shifted Bayer so the shell does not sit on the sun raster
        if (dens <= bayer8(cell + vec2(4.0, 2.0))) discard;
        outIdx(1.0);
      }`,
  });
}

// ---------------------------------------------------------------- flat lit dither (boxes, panels)
export function flatMaterial(g: Globals, o: { level: number; idx?: number; ambient?: number; cells?: boolean; empty?: number; double?: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    defines: o.cells ? { CELLS: 1 } : {},
    side: o.double ? DoubleSide : FrontSide,
    uniforms: {
      ...g,
      uCenter: { value: new Vector2() },
      uLight: { value: new Vector3(0.5, 0.5, 0.7).normalize() },
      uLevel: { value: o.level },
      uAmb: { value: o.ambient ?? 0.35 },
      uIdx: { value: o.idx ?? 1 },
      uFlash: { value: 0 },
      uCells: { value: 0 },
      uPairs: { value: 99 },
      uEmpty: { value: o.empty ?? 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      #ifdef CELLS
      attribute float aCell;
      flat varying float vCell;
      #endif
      void main() {
        vN = normalize(normalMatrix * normal);
        #ifdef CELLS
        vCell = aCell;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      varying vec3 vN;
      #ifdef CELLS
      flat varying float vCell;
      uniform float uCells, uEmpty, uPairs;
      #endif
      uniform vec2 uCenter; uniform vec3 uLight; uniform float uLevel, uAmb, uIdx, uFlash;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float lam = abs(dot(n, uLight));
        float level = uLevel * (uAmb + (1.0 - uAmb) * lam);
        #ifdef CELLS
        if (vCell < -0.5 && -vCell - 1.0 >= uPairs) discard;
        if (vCell >= uCells) level = uEmpty;
        #endif
        vec2 cell = rasterCell(floor(gl_FragCoord.xy), uCenter);
        float on = level > bayer8(cell) ? 1.0 : 0.0;
        if (uFlash > 0.5) on = 1.0 - on;
        outIdx(on * uIdx);
      }`,
  });
}

// ---------------------------------------------------------------- lines (1 board pixel)
export function lineMaterial(g: Globals, idx = 1, counted = false): ShaderMaterial {
  return new ShaderMaterial({
    defines: counted ? { COUNTED: 1 } : {},
    uniforms: { ...g, uIdx: { value: idx }, uFlash: { value: 0 }, uCount: { value: 0 } },
    vertexShader:
      VERT_HEAD +
      /* glsl */ `
      #ifdef COUNTED
      attribute float aI;
      uniform float uCount;
      #endif
      void main() {
        #ifdef COUNTED
        if (aI >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        #endif
        gl_Position = snapClip(projectionMatrix * modelViewMatrix * vec4(position, 1.0), 1.0);
      }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      uniform float uIdx, uFlash;
      void main() { outIdx(uFlash > 0.5 ? 2.0 : uIdx); }`,
  });
}

// ---------------------------------------------------------------- points
/**
 * Generic hard-pixel points. `body` runs in the vertex shader with `pos` (vec3, starts at
 * position), `vis` (0 hides), `idx` (colour index) and `size` in scope; `decl` declares
 * attributes / uniforms. Motion lives here, never on the CPU.
 */
export function pointsMaterial(
  g: Globals,
  o: { decl?: string; body?: string; uniforms?: Record<string, { value: unknown }>; idx?: number; size?: number; depthTest?: boolean },
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...g, uIdx: { value: o.idx ?? 1 }, uSize: { value: o.size ?? 1 }, uFlash: { value: 0 }, ...(o.uniforms ?? {}) },
    depthWrite: false,
    depthTest: o.depthTest ?? true,
    vertexShader:
      VERT_HEAD +
      /* glsl */ `
      uniform float uIdx, uSize, uFlash;
      flat varying float vIdx;
      ${o.decl ?? ""}
      void main() {
        vec3 pos = position;
        float vis = 1.0;
        float idx = uIdx;
        float size = uSize;
        ${o.body ?? ""}
        if (uFlash > 0.5) idx = 2.0;
        vIdx = idx;
        if (vis < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
        gl_Position = snapClip(projectionMatrix * modelViewMatrix * vec4(pos, 1.0), size);
        gl_PointSize = size;
      }`,
    fragmentShader:
      FRAG_HEAD +
      /* glsl */ `
      flat varying float vIdx;
      void main() { outIdx(vIdx); }`,
  });
}

// ---------------------------------------------------------------- output pass
export function outputMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      tA: { value: null },
      tB: { value: null },
      uP: { value: 2 },
      uMode: { value: 0 },
      uT: { value: 0 },
      uBg: { value: new Vector3() },
      uFg: { value: new Vector3() },
      uAc: { value: new Vector3() },
      uFlashAll: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader:
      BAYER +
      /* glsl */ `
      uniform sampler2D tA, tB;
      uniform float uP, uT, uFlashAll;
      uniform int uMode;
      uniform vec3 uBg, uFg, uAc;
      vec3 pick(float i) { return i < 0.5 ? uBg : (i < 1.5 ? uFg : uAc); }
      float fetch(sampler2D t, ivec2 c) { return floor(texelFetch(t, c, 0).r * 2.0 + 0.5); }
      void main() {
        ivec2 c = ivec2(floor(gl_FragCoord.xy / uP));
        float a = fetch(tA, c);
        vec3 col = pick(a);
        if (uMode == 1) {
          if (bayer8(vec2(c)) < uT) col = pick(fetch(tB, c));
        } else if (uMode == 2) {
          col = mix(col, pick(fetch(tB, c)), uT);
        }
        if (uFlashAll > 0.5 && a < 0.5 && bayer8(vec2(c)) < 0.5) col = uAc;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}
