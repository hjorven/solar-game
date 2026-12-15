// A PixBuf drawn into a board's render target: full-screen triangle, the texture holds
// 0 transparent / 1 ground / 2 ink / 3 accent per board pixel (top-left origin).
import { BufferGeometry, DataTexture, Float32BufferAttribute, Mesh, NearestFilter, RedFormat, ShaderMaterial, UnsignedByteType } from "three";
import { OUT_IDX } from "../shaders/common.ts";
import { PixBuf } from "../paint/pixbuf.ts";

let tri: BufferGeometry | null = null;
function TRI(): BufferGeometry {
  if (!tri) {
    tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  }
  return tri;
}
export function disposeLayerShared(): void {
  tri?.dispose();
  tri = null;
}
export function isLayerGeometry(g: BufferGeometry): boolean {
  return g === tri;
}

export class PixLayer {
  readonly buf = new PixBuf();
  readonly mesh: Mesh;
  private tex: DataTexture;
  private mat: ShaderMaterial;
  /** key of the last paint; boards compare to skip repaints */
  key = "";
  constructor(order: number) {
    this.tex = this.makeTex();
    this.mat = new ShaderMaterial({
      uniforms: { uTex: { value: this.tex } },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader:
        OUT_IDX +
        /* glsl */ `
        uniform sampler2D uTex;
        void main() {
          ivec2 sz = textureSize(uTex, 0);
          ivec2 c = ivec2(floor(gl_FragCoord.xy));
          if (c.x >= sz.x || c.y >= sz.y) discard;
          float v = floor(texelFetch(uTex, ivec2(c.x, sz.y - 1 - c.y), 0).r * 255.0 + 0.5);
          if (v < 0.5) discard;
          outIdx(v - 1.0);
        }`,
    });
    this.mesh = new Mesh(TRI(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }
  private makeTex(): DataTexture {
    const t = new DataTexture(this.buf.data, this.buf.w, this.buf.h, RedFormat, UnsignedByteType);
    t.minFilter = t.magFilter = NearestFilter;
    t.generateMipmaps = false;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }
  /** match the render target size; returns true if the buffer was reallocated */
  size(w: number, h: number): boolean {
    if (this.buf.w === w && this.buf.h === h) return false;
    this.buf.resize(w, h);
    this.tex.dispose();
    this.tex = this.makeTex();
    this.mat.uniforms.uTex.value = this.tex;
    this.key = "";
    return true;
  }
  /** upload after painting */
  commit(): void {
    this.tex.image.data = this.buf.data;
    this.tex.needsUpdate = true;
  }
  dispose(): void {
    this.tex.dispose();
    this.mat.dispose();
  }
}
