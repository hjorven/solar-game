// Camera maths of plan 3.5 (no WebGL): target in the middle of the field, fit radius fills half the
// short side, keepFit keeps the size and only shifts.
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { fieldCamera, placeCamera } from "./camera.ts";

function px(cam: PerspectiveCamera, p: Vector3, W: number, H: number): [number, number] {
  const v = p.clone().project(cam);
  return [(v.x * 0.5 + 0.5) * W, (1 - (v.y * 0.5 + 0.5)) * H];
}

describe("camera with insets", () => {
  const W = 375, H = 401;
  const ins = { top: 34, right: 28, bottom: 0, left: 0 };
  const vw = W - 28, vh = H - 34;

  for (const [yaw, pitch] of [[0, 0], [0.15, 0.1], [-0.4, 0.5]]) {
    it(`target in the field centre, fit fills half the short side (yaw ${yaw}, pitch ${pitch})`, () => {
      const cam = new PerspectiveCamera(30, 1, 0.1, 1000);
      const target = new Vector3(0.3, -0.2, 0.1);
      const fit = 1.7;
      placeCamera(cam, target, fit, yaw, pitch, 1, W, H, ins);
      const [x, y] = px(cam, target, W, H);
      expect(Math.abs(x - (ins.left + vw / 2))).toBeLessThan(0.5);
      expect(Math.abs(y - (ins.top + vh / 2))).toBeLessThan(0.5);
      // a point fit away from the target, perpendicular to the view direction
      const up = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      const [, y2] = px(cam, target.clone().addScaledVector(up, fit), W, H);
      const r = Math.abs(y2 - y);
      // perspective: the tangent point projects slightly larger than fit/dist; within 1 px
      expect(Math.abs(r - Math.min(vw, vh) / 2)).toBeLessThan(1);
    });
  }

  it("anchor fraction moves the target inside the field", () => {
    const cam = new PerspectiveCamera(30, 1, 0.1, 1000);
    const target = new Vector3();
    placeCamera(cam, target, 1, 0, 0, 1, W, H, ins, 0.45, 0.4);
    const [x, y] = px(cam, target, W, H);
    expect(Math.abs(x - (ins.left + 0.45 * vw))).toBeLessThan(0.5);
    expect(Math.abs(y - (ins.top + 0.4 * vh))).toBeLessThan(0.5);
  });

  it("keepFit keeps the distance of the field without the sheet", () => {
    const sheet = { ...ins, bottom: 260 };
    const a = fieldCamera(W, H, ins, 30, 1.5, 1);
    const b = fieldCamera(W, H, sheet, 30, 1.5, 1, 0.5, 0.5, ins);
    const c = fieldCamera(W, H, sheet, 30, 1.5, 1);
    expect(b.dist).toBeCloseTo(a.dist, 9);
    expect(c.dist).toBeGreaterThan(a.dist * 1.5); // without keepFit the picture shrinks
    // the centre moves into the visible rest
    const cam = new PerspectiveCamera(30, 1, 0.1, 1000);
    placeCamera(cam, new Vector3(), 1.5, 0, 0, 1, W, H, sheet, 0.5, 0.5, ins);
    const [, y] = px(cam, new Vector3(), W, H);
    expect(Math.abs(y - (34 + (H - 34 - 260) / 2))).toBeLessThan(0.5);
  });
});
