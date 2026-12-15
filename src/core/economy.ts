// Costs, outputs, purchases.
import {
  BUILDING,
  BUILDINGS,
  CAL_STEP,
  ETA_CAP,
  FACTORY_MILESTONES,
  GEN_IDS,
  GROW,
  MASS_IDS,
  PROJECTS,
  UPGRADE,
  UPGRADES_P5,
  isMilestone,
  milestoneMult,
  type BuildingId,
  type GenId,
  type MassId,
  type ProjectId,
  type UpgradeDef,
} from "./balance.ts";
import { pushEvent } from "./events.ts";
import { bonusOf, has, type GameState } from "./state.ts";
import { enterPhase } from "./swarm.ts";

// ---------- cost formulas (03 §7.6) ----------

/** cost of k buildings from count n */
export function costK(base: number, n: number, k: number): number {
  if (base === 0 || k <= 0) return 0;
  return (base * GROW ** n * (GROW ** k - 1)) / (GROW - 1);
}

/** largest k affordable with `have` for one cost kind */
export function maxK(base: number, n: number, have: number): number {
  if (base <= 0) return Infinity;
  if (!Number.isFinite(have) || have <= 0) return 0;
  let k = Math.floor(Math.log(1 + (have * (GROW - 1)) / (base * GROW ** n)) / Math.log(GROW));
  k = Math.max(0, k);
  // guard against rounding
  while (k > 0 && costK(base, n, k) > have) k--;
  while (costK(base, n, k + 1) <= have) k++;
  return k;
}

export function count(s: GameState, id: BuildingId): number {
  if (id === "foundry") return s.nF;
  if (id === "calib") return s.kal;
  if ((GEN_IDS as string[]).includes(id)) return s.gen[id as GenId];
  return s.mass[id as MassId];
}

export function buildingCost(s: GameState, id: BuildingId, k = 1): { E: number; M: number } {
  const b = BUILDING[id];
  const n = count(s, id);
  return { E: costK(b.costE, n, k), M: costK(b.costM, n, k) };
}

export function maxAffordable(s: GameState, id: BuildingId): number {
  const b = BUILDING[id];
  const n = count(s, id);
  return Math.min(maxK(b.costE, n, s.E), maxK(b.costM, n, s.M));
}

export function upgradeCost(s: GameState, u: UpgradeDef): number {
  return u.scaleL ? u.costE * s.star.L : u.costE;
}

export function projectCost(id: ProjectId): { E: number; M: number } {
  const p = PROJECTS.find((x) => x.id === id)!;
  return { E: p.costE, M: p.costM };
}

// ---------- outputs ----------

function ringMasterMult(s: GameState): number {
  if (!s.meta.cards.includes("ringMaster")) return 1;
  let closed = 0;
  for (const w of s.swarms) closed += w.closed;
  return 1 + 0.05 * closed;
}

/** generator power (W), optional overrides for what-if evaluation */
export function powerGen(s: GameState, gen?: Record<GenId, number>, emul?: number): number {
  const g = gen ?? s.gen;
  let sum = 0;
  for (const id of GEN_IDS) {
    const n = g[id];
    if (n > 0) sum += BUILDING[id].out * n * milestoneMult(n);
  }
  return sum * (emul ?? s.emul) * bonusOf(s) * ringMasterMult(s);
}

/** effective swarm efficiency (never above 50 %) */
export function effEta(s: GameState, kal?: number): number {
  return Math.min(ETA_CAP, s.eta * (1 + CAL_STEP * (kal ?? s.kal)));
}

export function powerSwarm(s: GameState, kal?: number): number {
  let A = 0;
  for (const w of s.swarms) A += w.A;
  return A * s.star.flux * effEta(s, kal);
}

export function power(s: GameState): number {
  return powerGen(s) + powerSwarm(s);
}

/** mass rate t/s */
export function massRate(s: GameState, mass?: Record<MassId, number>, mmul?: number): number {
  const m = mass ?? s.mass;
  let sum = 0;
  for (const id of MASS_IDS) {
    const n = m[id];
    if (n > 0) sum += BUILDING[id].out * n * milestoneMult(n);
  }
  return sum * (mmul ?? s.mmul) * bonusOf(s);
}

/** sail output per factory (m²/s) */
export function factoryRate(s: GameState): number {
  return s.fmul * bonusOf(s);
}

// ---------- availability ----------

export function buildingVisible(s: GameState, id: BuildingId): boolean {
  return BUILDING[id].phase <= s.phase;
}

export function upgradeAvailable(s: GameState, u: UpgradeDef): boolean {
  if (has(s, u.id)) return false;
  return u.phase <= s.phase;
}

/** next open project of the current phase, or null in phase 5 */
export function currentProject(s: GameState): ProjectId | null {
  const p = PROJECTS.find((x) => x.phase === s.phase);
  return p && !has(s, p.id) ? p.id : null;
}

export function canBuyProject(s: GameState, id: ProjectId): boolean {
  const p = PROJECTS.find((x) => x.id === id)!;
  if (p.phase !== s.phase || has(s, id)) return false;
  if (p.requires && !has(s, p.requires)) return false;
  return s.E >= p.costE && s.M >= p.costM;
}

// ---------- purchases ----------

function notePurchase(s: GameState, auto: boolean): void {
  if (!auto) {
    s.run.purchases++;
    s.meta.totals.purchases++;
  }
  const gap = s.t - s.run.lastBuy;
  if (gap > s.run.maxPause && s.phase < 5) s.run.maxPause = gap;
  s.run.lastBuy = s.t;
}

/** buy k of a building. Returns number bought. */
export function buyBuilding(s: GameState, id: BuildingId, k: number, auto = false): number {
  if (!buildingVisible(s, id) || !Number.isInteger(k) || k <= 0) return 0;
  const n0 = count(s, id);
  const c = buildingCost(s, id, k);
  if (c.E > s.E || c.M > s.M) return 0;
  s.E -= c.E;
  s.M -= c.M;
  const b = BUILDING[id];
  if (id === "foundry") {
    s.nF += k;
    s.F += k;
  } else if (id === "calib") s.kal += k;
  else if (b.kind === "gen") s.gen[id as GenId] += k;
  else s.mass[id as MassId] += k;
  notePurchase(s, auto);
  pushEvent(s.events, { type: "purchase", building: id, qty: k, auto });
  if (b.milestones) {
    for (let n = n0 + 1; n <= n0 + k; n++) if (isMilestone(n)) pushEvent(s.events, { type: "milestone", building: id, n });
  }
  if (id === "foundry" && !s.hints.includes("factory")) hint(s, "factory");
  checkFactoryMilestones(s);
  return k;
}

export function checkFactoryMilestones(s: GameState): void {
  while (s.factoryMs < FACTORY_MILESTONES.length && s.F >= FACTORY_MILESTONES[s.factoryMs]) {
    pushEvent(s.events, { type: "factoryMilestone", n: FACTORY_MILESTONES[s.factoryMs] });
    s.factoryMs++;
  }
}

export function applyUpgrade(s: GameState, u: UpgradeDef): void {
  s.owned.push(u.id);
  switch (u.kind) {
    case "emul":
      s.emul *= u.value;
      break;
    case "mmul":
      s.mmul *= u.value;
      break;
    case "fmul":
      s.fmul *= u.value;
      break;
    case "rho":
      s.rho = Math.min(s.rho, u.value);
      break;
    case "auto":
      s.auto = Math.max(s.auto, u.value);
      break;
    case "rk":
      s.rk += 1;
      break;
    case "eta":
      s.eta = Math.max(s.eta, u.value);
      break;
  }
}

export function buyUpgrade(s: GameState, id: string, auto = false): boolean {
  const u = UPGRADE[id];
  if (!u || !upgradeAvailable(s, u)) return false;
  const c = upgradeCost(s, u);
  if (s.E < c || s.M < u.costM) return false;
  s.E -= c;
  s.M -= u.costM;
  applyUpgrade(s, u);
  notePurchase(s, auto);
  pushEvent(s.events, { type: "upgrade", id, auto });
  return true;
}

export function buyProject(s: GameState, id: ProjectId, auto = false): boolean {
  if (!canBuyProject(s, id)) return false;
  const p = PROJECTS.find((x) => x.id === id)!;
  s.E -= p.costE;
  s.M -= p.costM;
  s.owned.push(id);
  notePurchase(s, auto);
  pushEvent(s.events, { type: "project", id, auto });
  if (s.queued === id) s.queued = null;
  enterPhase(s, s.phase + 1);
  return true;
}

export function hint(s: GameState, id: Parameters<typeof pushHint>[1]): void {
  pushHint(s, id);
}
function pushHint(s: GameState, id: import("./events.ts").HintId): void {
  if (s.hints.includes(id)) return;
  s.hints.push(id);
  pushEvent(s.events, { type: "hint", id });
}

/** next phase-5 upgrade in order (automation / test player), or null */
export function nextP5Upgrade(s: GameState): UpgradeDef | null {
  for (const u of UPGRADES_P5) if (!has(s, u.id)) return u;
  return null;
}

/** Payback time (s) of one more building: cost / added power. Energy buildings only, else null. */
export function payback(s: GameState, id: BuildingId): number | null {
  const b = BUILDING[id];
  if (b.kind !== "gen") return null;
  const g2 = { ...s.gen, [id]: s.gen[id as GenId] + 1 };
  const dP = powerGen(s, g2) - powerGen(s);
  if (dP <= 0) return null;
  return buildingCost(s, id).E / dP;
}

export const ALL_BUILDINGS = BUILDINGS.map((b) => b.id);
