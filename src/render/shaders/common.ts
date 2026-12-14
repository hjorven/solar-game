// Shared GLSL chunks. All materials write a colour INDEX into the red channel of the
// board render target: 0 = ground, 1 = ink, 2 = accent (stored as idx / 2).
// three.js (WebGL 2) compiles everything as GLSL ES 3.00 and maps attribute/varying/gl_FragColor.

/** Uniforms shared by every material (same objects, updated once per frame). */
export const GLOBAL_DECL = /* glsl */ `
uniform vec2 uRes;      // render target size in board pixels
uniform float uAnchor;  // 1 = Bayer cell anchored at object centre, 0 = screen raster
uniform float uTime;    // seconds
uniform float uBoost;   // 0..1 flare boost (denser raster for light)
`;

export const BAYER = /* glsl */ `
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a) + 0.5 / 64.0; }
`;

export const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i), n100 = hash13(i + vec3(1,0,0)), n010 = hash13(i + vec3(0,1,0)), n110 = hash13(i + vec3(1,1,0));
  float n001 = hash13(i + vec3(0,0,1)), n101 = hash13(i + vec3(1,0,1)), n011 = hash13(i + vec3(0,1,1)), n111 = hash13(i + vec3(1,1,1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
  return s / 0.9375;
}
`;

/** Snap a clip-space position to the centre of a board pixel (odd sizes) or a pixel corner (even). */
export const SNAP = /* glsl */ `
vec4 snapClip(vec4 clip, float size) {
  if (clip.w <= 0.0) return clip;
  vec2 ndc = clip.xy / clip.w;
  float off = mod(size, 2.0) * 0.5;
  vec2 px = floor((ndc * 0.5 + 0.5) * uRes) + off;
  clip.xy = (px / uRes * 2.0 - 1.0) * clip.w;
  return clip;
}
`;

export const OUT_IDX = /* glsl */ `
void outIdx(float idx) { gl_FragColor = vec4(idx * 0.5, 0.0, 0.0, 1.0); }
`;

/** Cell of the raster for an object whose (exact) screen centre is c. */
export const CELL = /* glsl */ `
vec2 rasterCell(vec2 fc, vec2 c) { return fc - floor(c) * uAnchor; }
`;
