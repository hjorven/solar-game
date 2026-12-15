// Orbit camera rig: drag rotates (yaw free, pitch ±60°), inertia 0.9 per 60 Hz frame,
// zoom 0.6..1.6 inside a board, idle return after 20 s with slow drift (0.5°/s).
import type { PerspectiveCamera, Vector3 } from "three";

export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 1.6;
const PITCH_MAX = (60 * Math.PI) / 180;
const DRIFT = (0.5 * Math.PI) / 180;
export const IDLE_AFTER = 20;

export class CameraRig {
  yaw = 0;
  pitch = 0.3;
  zoom = 1;
  zoomTarget = 1;
  vYaw = 0;
  vPitch = 0;
  defYaw = 0;
  defPitch = 0.3;
  dragging = false;

  reset(defYaw: number, defPitch: number, zoom = 1): void {
    this.defYaw = this.yaw = defYaw;
    this.defPitch = this.pitch = defPitch;
    this.zoom = this.zoomTarget = zoom;
    this.vYaw = this.vPitch = 0;
  }

  drag(dxCss: number, dyCss: number, dt: number): void {
    const k = 0.006;
    const dy = dxCss * k, dp = dyCss * k;
    this.yaw += dy;
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.pitch + dp));
    if (dt > 0) {
      const f = Math.min(1, dt * 60) / Math.max(1e-3, dt * 60);
      this.vYaw = dy * f;
      this.vPitch = dp * f;
    }
  }

  /** returns true if zoom pushed beyond an edge: -1 = beyond min (zoom out), +1 = beyond max */
  zoomBy(factor: number): -1 | 0 | 1 {
    const z = this.zoomTarget * factor;
    if (z < ZOOM_MIN - 1e-6) {
      const was = this.zoomTarget;
      this.zoomTarget = ZOOM_MIN;
      return was <= ZOOM_MIN + 1e-3 ? -1 : 0;
    }
    if (z > ZOOM_MAX + 1e-6) {
      const was = this.zoomTarget;
      this.zoomTarget = ZOOM_MAX;
      return was >= ZOOM_MAX - 1e-3 ? 1 : 0;
    }
    this.zoomTarget = z;
    return 0;
  }

  step(dt: number, idleFor: number, reduced: boolean): void {
    const f = Math.pow(0.9, dt * 60);
    if (!this.dragging) {
      this.yaw += this.vYaw * dt * 60;
      this.pitch += this.vPitch * dt * 60;
      this.vYaw *= f;
      this.vPitch *= f;
      if (this.pitch > PITCH_MAX) { this.pitch = PITCH_MAX; this.vPitch = 0; }
      if (this.pitch < -PITCH_MAX) { this.pitch = -PITCH_MAX; this.vPitch = 0; }
    }
    if (idleFor > IDLE_AFTER && !this.dragging) {
      const e = 1 - Math.exp(-dt * 0.6);
      this.pitch += (this.defPitch - this.pitch) * e;
      this.zoomTarget += (1 - this.zoomTarget) * e;
      if (!reduced) this.yaw += DRIFT * dt;
    }
    // damped zoom, settles on the target
    const ez = 1 - Math.exp(-dt * 10);
    this.zoom += (this.zoomTarget - this.zoom) * ez;
    if (Math.abs(this.zoom - this.zoomTarget) < 1e-4) this.zoom = this.zoomTarget;
  }
}

export interface FieldInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FieldCam {
  /** camera distance to the target */
  dist: number;
  /** view offset (same unit as W, H) */
  offX: number;
  offY: number;
}

/**
 * Camera for the visible field (plan 3.5). W, H = drawing area; ins = covered margins (same unit);
 * the target appears at the field fraction (ax, ay) (0,0 top left), radius `fit` fills half the
 * short side of the field at zoom 1. `sizeIns` (keepFit): margins whose field sets the distance,
 * the offset still follows `ins`.
 */
export function fieldCamera(W: number, H: number, ins: FieldInsets, fovDeg: number, fit: number, zoom: number, ax = 0.5, ay = 0.5, sizeIns: FieldInsets = ins): FieldCam {
  const vw = Math.max(1, W - ins.left - ins.right), vh = Math.max(1, H - ins.top - ins.bottom);
  const sw = Math.max(1, W - sizeIns.left - sizeIns.right), sh = Math.max(1, H - sizeIns.top - sizeIns.bottom);
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const dist = fit / (tanHalf * Math.min(sh / H, (W / H) * (sw / W))) / zoom;
  return { dist, offX: W / 2 - ins.left - ax * vw, offY: H / 2 - ins.top - ay * vh };
}

const NO_INSETS: FieldInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Place a camera around target so that radius `fit` fills half the shorter side of the field at
 * zoom 1 and the target sits at the field fraction (ax, ay). W, H, insets in board pixels.
 */
export function placeCamera(
  cam: PerspectiveCamera,
  target: Vector3,
  fit: number,
  yaw: number,
  pitch: number,
  zoom: number,
  W: number,
  H: number,
  ins: FieldInsets = NO_INSETS,
  ax = 0.5,
  ay = 0.5,
  sizeIns: FieldInsets = ins,
): void {
  const f = fieldCamera(W, H, ins, cam.fov, fit, zoom, ax, ay, sizeIns);
  const dist = f.dist;
  const cp = Math.cos(pitch);
  cam.position.set(target.x + Math.sin(yaw) * cp * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * cp * dist);
  cam.aspect = W / H;
  cam.near = Math.max(0.01, dist * 0.02);
  cam.far = 3000;
  cam.lookAt(target);
  if (Math.abs(f.offX) > 1e-6 || Math.abs(f.offY) > 1e-6) cam.setViewOffset(W, H, f.offX, f.offY, W, H);
  else cam.clearViewOffset();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
}
