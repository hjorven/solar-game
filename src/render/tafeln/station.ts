// Board 2: space station. Earth as an engraved globe, the station on a dotted orbit.
// Every Station Module docks onto a tree (up to 30 visible), Mirror Sails are bright plates.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, LineSegments, Mesh, Object3D, PlaneGeometry, Vector3 } from "three";
import { DETAIL, flatMaterial, lineMaterial, type Globals } from "../shaders/materials.ts";
import { Board, Body, dottedOrbit, starField, toPx, type FrameCtx } from "./common.ts";

const MAX_MODULES = 30;
const MAX_MIRRORS = 12;
const ORBIT = 1.62;
const ORBIT_TILT = 0.38;

/** module slots: main axis grows outwards, branches up/down */
function moduleSlots(): Vector3[] {
  const s: Vector3[] = [];
  const dx = 0.085, dy = 0.07;
  for (let j = 1; s.length < MAX_MODULES; j++) {
    s.push(new Vector3(dx * j, 0, 0), new Vector3(-dx * j, 0, 0));
    if (j >= 1) s.push(new Vector3(dx * j, dy, 0), new Vector3(-dx * j, -dy, 0));
    if (j >= 2) s.push(new Vector3(dx * (j - 1), -dy, 0), new Vector3(-dx * (j - 1), dy, 0));
  }
  return s.slice(0, MAX_MODULES);
}

export class StationBoard extends Board {
  readonly phase = 2 as const;
  private earth: Body;
  private station = new Object3D();
  private stPivot = new Object3D();
  private modMat;
  private mods: Mesh[] = [];
  private mirMat;
  private mirrors: Mesh[] = [];
  private panelMat;
  private truss: LineSegments;
  private light = new Vector3(-0.8, 0.35, 0.55).normalize();

  constructor(g: Globals) {
    super(g);
    this.fit = 2.05;
    this.pitch = 0.32;
    this.yaw = 0.0;
    this.scene.add(starField(g, 400, 5200, 2));
    this.earth = new Body(g, 1, { mode: "hatch", detail: DETAIL.earth, idx: 1, rim: true, gain: 1.12, ambient: 0.1, seed: 2.0 }, 64);
    this.earth.mesh.rotation.set(0.35, 0, 0.2);
    this.scene.add(this.earth.mesh);

    const orbit = dottedOrbit(this.g, ORBIT, 330);
    orbit.rotation.x = ORBIT_TILT;
    this.scene.add(orbit);
    this.stPivot.rotation.x = ORBIT_TILT;
    this.stPivot.add(this.station);
    this.scene.add(this.stPivot);

    // station: core + modules + two solar wings (scaled up for readability)
    this.modMat = flatMaterial(g, { level: 1.4, ambient: 0.7 });
    const box = new BoxGeometry(0.075, 0.05, 0.05);
    const core = new Mesh(new BoxGeometry(0.1, 0.06, 0.06), this.modMat);
    this.station.add(core);
    for (const p of moduleSlots()) {
      const m = new Mesh(box, this.modMat);
      m.position.copy(p);
      if (p.y !== 0) m.rotation.z = Math.PI / 2;
      this.mods.push(m);
      this.station.add(m);
    }
    this.panelMat = flatMaterial(g, { level: 0.5, ambient: 0.6, double: true });
    const pg = new PlaneGeometry(0.12, 0.34);
    for (const sx of [-1, 1]) {
      const pm = new Mesh(pg, this.panelMat);
      pm.position.set(0, 0, sx * 0.13);
      pm.rotation.x = Math.PI / 2;
      pm.rotation.z = Math.PI / 2;
      this.station.add(pm);
    }
    const tg = new BufferGeometry();
    tg.setAttribute("position", new Float32BufferAttribute([0, 0, -0.3, 0, 0, 0.3], 3));
    this.truss = new LineSegments(tg, lineMaterial(g, 1));
    this.station.add(this.truss);

    this.mirMat = flatMaterial(g, { level: 1.4, ambient: 0.7, double: true });
    const mg = new PlaneGeometry(0.11, 0.11);
    for (let i = 0; i < MAX_MIRRORS; i++) {
      const m = new Mesh(mg, this.mirMat);
      const a = (i / MAX_MIRRORS) * Math.PI * 2;
      const r = 0.36 + (i % 2) * 0.08;
      m.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.75, 0.05 * Math.sin(a * 3));
      m.rotation.set(0.5, 0.3 + a, 0);
      this.mirrors.push(m);
      this.station.add(m);
    }
    this.station.scale.setScalar(1.6);
    this.addFlash(["tap", "module"], [this.modMat]);
    this.addFlash(["mirror"], [this.mirMat]);
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    const a = 0.25 + t * 0.012;
    this.station.position.set(Math.sin(a) * ORBIT, 0, Math.cos(a) * ORBIT);
    this.station.rotation.y = a + Math.PI / 2;
    this.earth.mesh.rotation.y = t * 0.01;
    this.scene.updateMatrixWorld(true);

    const n = Math.min(MAX_MODULES, Math.max(0, Math.floor(v.modules)));
    this.mods.forEach((m, i) => (m.visible = i < n));
    const nm = Math.min(MAX_MIRRORS, Math.max(0, Math.floor(v.mirrors)));
    this.mirrors.forEach((m, i) => (m.visible = i < nm));

    this.earth.update(ctx, this.light, true);
    const c = toPx(this.station.getWorldPosition(new Vector3()), ctx.camera, ctx.res);
    const L = this.light.clone().transformDirection(ctx.camera.matrixWorldInverse);
    for (const m of [this.modMat, this.panelMat, this.mirMat]) {
      m.uniforms.uCenter.value.copy(c);
      (m.uniforms.uLight.value as Vector3).copy(L);
    }
    this.applyFlashes(t);
  }
}
