// One purchase decision used by both the automation (mode "auto") and the test player (mode "player").
// Port of shop() from sim_stufe4.py: goal = next project; buy only what shortens the time to it.
import {
  BUILDING,
  GEN_IDS,
  MASS_IDS,
  PROJECTS,
  UPGRADES_EARLY,
  UPGRADE,
  type BuildingId,
  type GenId,
  type MassId,
} from "./balance.ts";
import {
  buildingCost,
  buyBuilding,
  buyProject,
  buyUpgrade,
  canBuyProject,
  currentProject,
  effEta,
  factoryRate,
  massRate,
  nextP5Upgrade,
  powerGen,
  powerSwarm,
  upgradeCost,
} from "./economy.ts";
import { bonusOf, has, type GameState } from "./state.ts";

export type Choice =
  | { kind: "building"; id: BuildingId }
  | { kind: "upgrade"; id: string }
  | { kind: "project"; id: (typeof PROJECTS)[number]["id"] };

type Mode = "auto" | "player";

/** automation level that may buy this */
function autoAllows(s: GameState, kind: "gen" | "mass" | "foundry" | "calib" | "upgrade", phaseOf = 0): boolean {
  const on = (lvl: number) => s.auto >= lvl && s.autoOn[lvl - 1];
  if (kind === "gen") return on(2) || (on(1) && phaseOf === 1);
  if (kind === "mass" || kind === "foundry" || kind === "calib") return on(3);
  return on(4);
}

/** Prerequisites bought by the queue / lock even without automation (01 §7.5, K1/M3 of the core review):
 *  - queued Mercury project: Thin Film first
 *  - star 3 / belt rule: Graphene Foil as soon as ring 8 is reached */
export function prerequisite(s: GameState): string | null {
  if (s.phase === 4 && s.queued === "mercury" && !has(s, "thinFilm")) return "thinFilm";
  if (s.phase >= 5 && grapheneNeeded(s)) return "graphene";
  return null;
}

/** belt rule: ring 8 locked and reached */
export function grapheneNeeded(s: GameState): boolean {
  if (!s.star.rules.includes("belt") || has(s, "graphene")) return false;
  return s.swarms.some((w) => w.rings.length > 0 && w.A >= w.rings[7] * (1 - 1e-5));
}

export function chooseBuy(s: GameState, mode: Mode): Choice | null {
  if (s.done) return null;
  const player = mode === "player";
  const P = powerGen(s) + powerSwarm(s);
  const pre = prerequisite(s);
  if (pre && s.E >= upgradeCost(s, UPGRADE[pre])) return { kind: "upgrade", id: pre };

  if (s.phase >= 5) {
    // phase-5 upgrades in order, only the next one
    const u = nextP5Upgrade(s);
    if (u && s.E >= upgradeCost(s, u) && (player || autoAllows(s, "upgrade"))) return { kind: "upgrade", id: u.id };
    const ck = buildingCost(s, "calib");
    if (s.E >= ck.E && s.M >= ck.M && ck.E < 0.05 * s.E && (player || autoAllows(s, "calib"))) return { kind: "building", id: "calib" };
    if (ck.M > s.M && (player || autoAllows(s, "mass"))) {
      for (const id of MASS_IDS) {
        const c = buildingCost(s, id).E;
        if (s.E >= c && c < 0.02 * s.E) return { kind: "building", id };
      }
    }
    return null;
  }

  // ---- phases 1-4: goal = project of this phase
  const proj = PROJECTS.find((p) => p.phase === s.phase)!;
  let gE = proj.costE;
  const gM = proj.costM;
  const thin = UPGRADE.thinFilm;
  if (s.phase === 4 && !has(s, "thinFilm")) gE += thin.costE;
  const bonus = bonusOf(s);
  const mcons = s.phase === 4 ? s.F * s.fmul * bonus * s.rho : 0;
  const pm = massRate(s);
  const T = (E: number, M: number, P_: number, pm_: number): number => {
    const te = Math.max(0, gE - E) / Math.max(P_, 1e-12);
    const net = pm_ - mcons;
    const tm = M >= gM ? 0 : net > 1e-12 ? (gM - M) / net : 1e12;
    return Math.max(te, tm);
  };
  const T0 = T(s.E, s.M, P, pm);
  const cp = currentProject(s);
  if (cp && canBuyProject(s, cp) && (player || s.queued === cp)) return { kind: "project", id: cp };
  // automation with a queued project: nothing else (like the reference script; 01 §7.5).
  // Buying buildings that "pay back before the project" slowed casual players down in every variant tried.
  if (!player && s.queued) return null;

  const horizon = Math.min(T0, 1800);
  const flux = s.star.flux;
  const eta = effEta(s);
  const Psw = powerSwarm(s);
  type Cand = { Tn: number; c: Choice; cE: number; up?: string };
  const cands: Cand[] = [];
  for (const id of GEN_IDS) {
    const b = BUILDING[id];
    if (b.phase > s.phase) continue;
    const c = buildingCost(s, id);
    if (s.E < c.E || s.M < c.M) continue;
    if (!player && !autoAllows(s, "gen", b.phase)) continue;
    const g2 = { ...s.gen, [id]: s.gen[id as GenId] + 1 };
    cands.push({ Tn: T(s.E - c.E, s.M - c.M, powerGen(s, g2) + Psw, pm), c: { kind: "building", id }, cE: c.E });
  }
  for (const id of MASS_IDS) {
    const b = BUILDING[id];
    if (b.phase > s.phase) continue;
    const c = buildingCost(s, id);
    if (s.E < c.E) continue;
    if (!player && !autoAllows(s, "mass")) continue;
    const m2 = { ...s.mass, [id]: s.mass[id as MassId] + 1 };
    cands.push({ Tn: T(s.E - c.E, s.M, P, massRate(s, m2)), c: { kind: "building", id }, cE: c.E });
  }
  if (player) {
    for (const u of UPGRADES_EARLY) {
      if (has(s, u.id) || u.phase > s.phase || s.E < u.costE) continue;
      let Tn: number;
      if (u.kind === "emul") Tn = T(s.E - u.costE, s.M, powerGen(s, undefined, s.emul * u.value) + Psw, pm);
      else if (u.kind === "mmul") Tn = T(s.E - u.costE, s.M, P, massRate(s, undefined, s.mmul * u.value));
      else if (u.kind === "fmul")
        Tn = s.F > 0 ? T(s.E - u.costE, s.M, P + (s.F * s.fmul * (u.value - 1) * bonus * flux * eta * horizon) / 2, pm) : 1e18;
      else if (u.kind === "rho") Tn = T(s.E - u.costE + thin.costE, s.M, P, pm);
      else Tn = u.costE < 0.3 * Math.max(s.E, 1) ? T0 * 1.1 : 1e18; // automation: comfort, small premium ok
      cands.push({ Tn, c: { kind: "upgrade", id: u.id }, cE: u.costE, up: u.kind });
    }
  }
  if (s.phase >= 4) {
    const cf = buildingCost(s, "foundry");
    if (s.E >= cf.E && s.M >= cf.M && (player || autoAllows(s, "foundry"))) {
      const gain = (s.fmul * bonus * flux * eta * horizon) / 2;
      cands.push({ Tn: T(s.E - cf.E, s.M - cf.M, P + gain, pm - s.fmul * bonus * s.rho), c: { kind: "building", id: "foundry" }, cE: cf.E });
    }
    const ck = buildingCost(s, "calib");
    if (s.E >= ck.E && s.M >= ck.M && (player || autoAllows(s, "calib"))) {
      cands.push({ Tn: T(s.E - ck.E, s.M - ck.M, P + 0.05 * powerSwarm(s, 0), pm), c: { kind: "building", id: "calib" }, cE: ck.E });
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.Tn - b.Tn);
  for (const c of cands) {
    if (!player) {
      // automation without a queued project: cheap things only (<= 10 % of the store)
      if (c.cE > 0.1 * s.E) continue;
      return c.c;
    }
    if (c.up === "auto" || c.up === "rho") {
      if (c.Tn > T0 * 1.1 + 1) continue;
    } else if (c.Tn >= T0 * 0.999) continue;
    return c.c;
  }
  return null;
}

export function applyChoice(s: GameState, c: Choice, auto: boolean): boolean {
  if (c.kind === "building") return buyBuilding(s, c.id, 1, auto) > 0;
  if (c.kind === "upgrade") return buyUpgrade(s, c.id, auto);
  return buyProject(s, c.id, auto);
}

/** run decisions until nothing more is bought (max n). Returns purchases made. */
export function runShop(s: GameState, mode: Mode, max = 200): number {
  let n = 0;
  while (n < max) {
    const c = chooseBuy(s, mode);
    if (!c || !applyChoice(s, c, mode === "auto")) break;
    n++;
  }
  return n;
}

/** whether the automation could do anything at all (skip work otherwise) */
export function automationActive(s: GameState): boolean {
  return s.auto > 0 || s.queued !== null || grapheneNeeded(s);
}

export { factoryRate };
