// Read-only helpers for the UI: time to afford, ring forecast, dial readings, goal.
import { REP_CAP, UPGRADE, type ProjectId } from "./balance.ts";
import { currentProject, factoryRate, nextP5Upgrade, projectCost, upgradeCost } from "./economy.ts";
import { grapheneNeeded } from "./automation.ts";
import type { GameState } from "./state.ts";
import { ringFill } from "./swarm.ts";

/** seconds until affordable from the smoothed net inflow; 0 = now, Infinity = never/unknown */
export function timeToAfford(s: GameState, costE: number, costM = 0): number {
  const tE = costE <= s.E ? 0 : s.m.flowE > 0 ? (costE - s.E) / s.m.flowE : Infinity;
  const tM = costM <= s.M ? 0 : s.m.flowM > 0 ? (costM - s.M) / s.m.flowM : Infinity;
  return Math.max(tE, tM);
}

export const SETTLING_S = 300;

export interface RingForecast {
  /** next ring number 1..12, or 0 when all closed / not in phase 5 */
  ring: number;
  /** seconds, null while settling or unknown */
  seconds: number | null;
  settling: boolean;
}

/** ln(A_target / A) / g with g the smoothed log growth rate (03 §7.6) */
export function ringForecast(s: GameState, swarm = 0): RingForecast {
  const w = s.swarms[swarm];
  if (s.phase < 5 || !w || !w.rings.length || w.closed >= 12) return { ring: 0, seconds: null, settling: false };
  const ring = w.closed + 1;
  if (s.t - s.dialChangedAt < SETTLING_S) return { ring, seconds: null, settling: true };
  const g = s.m.growth;
  const target = w.rings[w.closed];
  if (g <= 0 || w.A <= 0) return { ring, seconds: null, settling: false };
  return { ring, seconds: Math.max(0, Math.log(target / w.A) / g), settling: false };
}

export interface DialReadings {
  /** factories double every … s (Infinity if not growing) */
  doubling: number;
  /** sails produced m²/s */
  sailRate: number;
  /** share of power used by replication (bar), 0..1 */
  repShare: number;
  /** limit line */
  limit: number;
  throttled: boolean;
  /** star 7: share of power used for lifting material */
  liftShare: number;
}

export function dialReadings(s: GameState): DialReadings {
  const P = Math.max(1e-30, s.m.P * s.m.mult);
  const r = s.m.newFRate / Math.max(1e-30, s.F);
  return {
    doubling: r > 0 ? Math.LN2 / r : Infinity,
    sailRate: s.m.sailRate,
    repShare: s.m.repE / P,
    limit: REP_CAP,
    throttled: s.m.throttled,
    liftShare: s.m.liftE / P,
  };
}

/** material left as coverage fraction (e.g. 1.9 = "Mercury left for 190 % coverage") */
export function sourceLeftCoverage(s: GameState): number {
  const target = s.swarms.reduce((a, w) => a + w.target, 0);
  return Math.max(0, s.star.src - s.mined) / s.rho / target;
}

export function sourceUsed(s: GameState): number {
  return Math.min(1, s.mined / s.star.src);
}

export type Goal =
  | { kind: "project"; id: ProjectId; costE: number; costM: number; seconds: number; queued: boolean; needs?: string }
  | {
      kind: "ring";
      ring: number;
      fill: number;
      seconds: number | null;
      settling: boolean;
      /** star 3: ring 8 waits for Graphene Foil (bought automatically when affordable) */
      needs?: { id: "graphene"; cost: number; seconds: number };
    }
  | { kind: "finalAct"; coverage: number; seconds: number }
  | { kind: "travel" };

/** what the goal plaque shows */
export function goal(s: GameState): Goal {
  if (s.done) return { kind: "travel" };
  const p = currentProject(s);
  if (p) {
    const c = projectCost(p);
    let cE = c.E;
    let needs: string | undefined;
    if (p === "mercury" && !s.owned.includes("thinFilm")) needs = "thinFilm";
    if (needs) cE += UPGRADE.thinFilm.costE;
    return { kind: "project", id: p, costE: c.E, costM: c.M, seconds: timeToAfford(s, cE, c.M), queued: s.queued === p, needs };
  }
  if (s.finalAct) {
    const w = s.swarms;
    const left = w.reduce((a, x) => a + Math.max(0, x.target - x.A), 0);
    const rate = Math.max(1e-30, s.m.sailRate);
    const cov = w.reduce((a, x) => a + x.A, 0) / w.reduce((a, x) => a + x.target, 0);
    return { kind: "finalAct", coverage: cov, seconds: left / rate };
  }
  const f = ringForecast(s, 0);
  if (grapheneNeeded(s)) {
    const cost = upgradeCost(s, UPGRADE.graphene);
    const sec = timeToAfford(s, cost);
    return { kind: "ring", ring: f.ring, fill: ringFill(s.swarms[0]), seconds: sec, settling: false, needs: { id: "graphene", cost, seconds: sec } };
  }
  return { kind: "ring", ring: f.ring, fill: ringFill(s.swarms[0]), seconds: f.seconds, settling: f.settling };
}

/** cost of the next phase-5 upgrade in order (for "next goal" in the welcome-back summary) */
export function nextUpgradeInfo(s: GameState): { id: string; cost: number; seconds: number } | null {
  const u = nextP5Upgrade(s);
  if (!u || s.phase < 5) return null;
  const c = upgradeCost(s, u);
  return { id: u.id, cost: c, seconds: timeToAfford(s, c) };
}

export { factoryRate };
