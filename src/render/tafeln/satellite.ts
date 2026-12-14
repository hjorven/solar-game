// Board 1: satellite. Big satellite in the middle, Earth's limb below, small sun top right.
// Cells fill the main panel pair (60 cells), every Panel Wing adds a panel pair on the truss,
// smallsats (up to 12) drift in the background. Tap flashes the panels in accent.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, LineSegments, Mesh, Object3D, Vector3 } from "three";
import { DETAIL, flatMaterial, lineMaterial, type Globals } from "../shaders/materials.ts";
import { Board, Body, rng, Star, starField, starStyle, toPx, type Disc, type FrameCtx } from "./common.ts";

const COLS = 6, ROWS = 5; // cells per panel
const PW = 1.2, PH = 0.72; // panel size
const ARM = 0.42; // x where a panel starts
const MAX_PAIRS = 5; // main pair + 4 wings
const PAIR_Y = [0, 0.88, -0.88, 1.76, -1.76];
const EARTH_LIGHT = new Vector3(0.45, 0.75, 0.5).normalize();

export class SatelliteBoard extends Board {
  readonly phase = 1 as const;
  private sat = new Object3D();
  private body: Mesh;
  private panelMat;
  private panelLines: LineSegments;
  private truss: LineSegments;
  private trussMat;
  private pairs: Object3D[] = [];
  private earth: Body;
  private sun: Star;
  private smallsats: LineSegments;
  private smallMat;
  private ssGroup = new Object3D();
  private fitSet = false;
  private sunPos = new Vector3(5.0, 3.6, -18);

  constructor(g: Globals) {
    super(g);
    this.fit = 1.95;
    this.pitch = 0.1;
    this.yaw = 0.15;
    this.target.set(0, -0.25, 0);
    this.scene.add(starField(g, 400, 5200, 1));

    // Earth limb (engraved), far below
    this.earth = new Body(g, 9, { mode: "hatch", detail: DETAIL.earth, idx: 1, rim: true, gain: 1.1, ambient: 0.1, seed: 2.0 }, 96);
    this.earth.mesh.position.set(1.2, -13.3, -7);
    this.earth.mesh.rotation.set(0.4, 0.2, 0.1);
    this.scene.add(this.earth.mesh);

    this.sun = new Star(g, { ...starStyle(1), radius: 0.42, corona: 0.5, fall: 1.6 });
    this.sun.group.position.copy(this.sunPos);
    this.scene.add(this.sun.group);

    // satellite body
    const bodyMat = flatMaterial(g, { level: 0.62, ambient: 0.3 });
    this.body = new Mesh(new BoxGeometry(0.5, 0.62, 0.42), bodyMat);
    this.sat.add(this.body);
    const edges = new LineSegments(boxEdges(0.5, 0.62, 0.42), lineMaterial(g, 1));
    this.sat.add(edges);

    // panels: one geometry for all panel pairs; main pair carries the cell index 0..59
    this.panelMat = flatMaterial(g, { level: 0.5, ambient: 0.55, cells: true, empty: 0, double: true });
    this.trussMat = lineMaterial(g, 1, true);
    const lineMat = lineMaterial(g, 1, true);
    const { faces, lines, truss } = buildPanels();
    for (let i = 0; i < MAX_PAIRS; i++) this.pairs.push(new Object3D());
    const panels = new Mesh(faces, this.panelMat);
    this.panelLines = new LineSegments(lines, lineMat);
    this.truss = new LineSegments(truss, this.trussMat);
    this.sat.add(panels, this.panelLines, this.truss);

    // antenna
    const ant = new BufferGeometry();
    ant.setAttribute("position", new Float32BufferAttribute([0.12, 0.12, 0.21, 0.12, 0.12, 0.5, 0.04, 0.12, 0.5, 0.2, 0.12, 0.5], 3));
    this.sat.add(new LineSegments(ant, lineMaterial(g, 1)));
    this.scene.add(this.sat);

    // smallsats: tiny crosses in the background
    const r = rng(12);
    const sp: number[] = [], si: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + r() * 0.3;
      const rad = 3.2 + r() * 1.6;
      const c = new Vector3(Math.cos(a) * rad, (r() - 0.5) * 2.6, Math.sin(a) * rad - 2.5);
      const s = 0.09;
      const seg = [
        [-s * 2, 0, 0], [-s * 0.6, 0, 0], [s * 0.6, 0, 0], [s * 2, 0, 0], // wings
        [-s * 0.5, -s * 0.5, 0], [s * 0.5, -s * 0.5, 0], [s * 0.5, -s * 0.5, 0], [s * 0.5, s * 0.5, 0],
        [s * 0.5, s * 0.5, 0], [-s * 0.5, s * 0.5, 0], [-s * 0.5, s * 0.5, 0], [-s * 0.5, -s * 0.5, 0],
        [-s * 2, -s * 0.5, 0], [-s * 2, s * 0.5, 0], [s * 2, -s * 0.5, 0], [s * 2, s * 0.5, 0],
      ];
      for (const v of seg) {
        sp.push(c.x + v[0], c.y + v[1], c.z + v[2]);
        si.push(i);
      }
    }
    const sg = new BufferGeometry();
    sg.setAttribute("position", new Float32BufferAttribute(sp, 3));
    sg.setAttribute("aI", new Float32BufferAttribute(si, 1));
    this.smallMat = lineMaterial(g, 1, true);
    this.smallsats = new LineSegments(sg, this.smallMat);
    this.ssGroup.add(this.smallsats);
    this.scene.add(this.ssGroup);

    this.addFlash(["tap", "cell", "coating"], [this.panelMat, lineMat]);
    this.addFlash(["wing"], [this.panelMat, lineMat]);
    this.addFlash(["smallsat"], [this.smallMat]);
  }

  sunDisc(): Disc | null {
    return this.sun.body.disc();
  }

  update(ctx: FrameCtx): void {
    const v = ctx.view;
    const t = ctx.t;
    this.sat.rotation.y = 0.38 * Math.sin(t * 0.05);
    this.sat.rotation.z = 0.04 * Math.sin(t * 0.031);
    this.ssGroup.rotation.y = t * 0.01;
    this.earth.mesh.rotation.y = 0.2 + t * 0.004;
    this.scene.updateMatrixWorld(true);

    const pairs = 1 + Math.min(Math.max(0, Math.floor(v.wings)), MAX_PAIRS - 1);
    // frame grows with the truss (eased so a purchase does not jump)
    const fitT = pairs >= 4 ? 2.75 : pairs >= 2 ? 2.2 : 1.95;
    this.fit = this.fitSet ? this.fit + (fitT - this.fit) * Math.min(1, ctx.dt * 2) : fitT;
    this.fitSet = true;
    this.target.y = pairs >= 4 ? 0 : pairs >= 2 ? -0.1 : -0.35;
    // geometry index: aI = pair index -> hidden when >= pairs
    this.trussMat.uniforms.uCount.value = pairs;
    (this.panelLines.material as ReturnType<typeof lineMaterial>).uniforms.uCount.value = pairs;
    this.panelMat.uniforms.uCells.value = Math.min(60, Math.max(0, v.cells));
    this.panelMat.uniforms.uPairs.value = pairs;
    this.smallMat.uniforms.uCount.value = Math.min(12, Math.max(0, v.smallsats));

    const satPx = toPx(this.sat.getWorldPosition(new Vector3()), ctx.camera, ctx.res);
    const L = this.sunPos.clone().normalize().transformDirection(ctx.camera.matrixWorldInverse);
    for (const m of [this.body.material, this.panelMat] as ReturnType<typeof flatMaterial>[]) {
      m.uniforms.uCenter.value.copy(satPx);
      (m.uniforms.uLight.value as Vector3).copy(L);
    }
    this.sun.update(ctx, 0, false);
    this.earth.update(ctx, EARTH_LIGHT, true);
    this.applyFlashes(t);
  }
}

function boxEdges(w: number, h: number, d: number): BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2;
  const c = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
  const p: number[] = [];
  for (const i of e) p.push(...c[i]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  return g;
}

/**
 * Panel faces (with aCell: main pair 0..59 in fill order, wing pairs 100+pair so they are always
 * "filled" once visible), grid lines (aI = pair) and truss lines (aI = pair).
 */
function buildPanels(): { faces: BufferGeometry; lines: BufferGeometry; truss: BufferGeometry } {
  const fp: number[] = [], fn: number[] = [], fc: number[] = [];
  const lp: number[] = [], li: number[] = [];
  const tp: number[] = [], ti: number[] = [];
  const cw = PW / COLS, ch = PH / ROWS;
  for (let pair = 0; pair < MAX_PAIRS; pair++) {
    const y0 = PAIR_Y[pair];
    for (const side of [-1, 1]) {
      const xs = (x: number) => side * (ARM + x);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          // fill order: from the body outwards, alternating sides, row by row from the middle
          const order = pair === 0 ? (c * ROWS + rowOrder(r)) * 2 + (side > 0 ? 1 : 0) : -1;
          const cell = pair === 0 ? order : -(pair + 1);
          const ax = xs(c * cw + 0.012), bx = xs((c + 1) * cw - 0.012);
          const ay = y0 - PH / 2 + r * ch + 0.012, by = y0 - PH / 2 + (r + 1) * ch - 0.012;
          const quad = [ax, ay, bx, ay, bx, by, ax, ay, bx, by, ax, by];
          for (let k = 0; k < 6; k++) {
            fp.push(quad[k * 2], quad[k * 2 + 1], 0);
            fn.push(0, 0, 1);
            fc.push(cell);
          }
        }
      }
      // outline + grid
      const x0 = xs(0), x1 = xs(PW), yb = y0 - PH / 2, yt = y0 + PH / 2;
      const seg = (a: number, b: number, c: number, d: number) => {
        lp.push(a, b, 0, c, d, 0);
        li.push(pair, pair);
      };
      seg(x0, yb, x1, yb);
      seg(x0, yt, x1, yt);
      seg(x0, yb, x0, yt);
      seg(x1, yb, x1, yt);
      for (let c = 1; c < COLS; c++) seg(xs(c * cw), yb, xs(c * cw), yt);
      for (let r = 1; r < ROWS; r++) seg(x0, yb + r * ch, x1, yb + r * ch);
      // arm from truss to panel
      tp.push(side * (pair === 0 ? 0.25 : 0), y0, 0, x0, y0, 0);
      ti.push(pair, pair);
    }
    if (pair > 0) {
      // truss from body to this pair
      const ys = Math.sign(y0) * 0.31;
      tp.push(0, ys, 0, 0, y0, 0);
      ti.push(pair, pair);
    }
  }
  const faces = new BufferGeometry();
  faces.setAttribute("position", new Float32BufferAttribute(fp, 3));
  faces.setAttribute("normal", new Float32BufferAttribute(fn, 3));
  faces.setAttribute("aCell", new Float32BufferAttribute(fc, 1));
  const lines = new BufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute(lp, 3));
  lines.setAttribute("aI", new Float32BufferAttribute(li, 1));
  const truss = new BufferGeometry();
  truss.setAttribute("position", new Float32BufferAttribute(tp, 3));
  truss.setAttribute("aI", new Float32BufferAttribute(ti, 1));
  return { faces, lines, truss };
}

function rowOrder(r: number): number {
  // middle row first, then alternating outwards: 2,1,3,0,4
  return [3, 1, 0, 2, 4][r];
}
