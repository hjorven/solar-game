// One logic step. Fixed dt (online 0.1 s, offline 1 s). Order as in the stage-2 script:
// power -> replication (max 80 % of power) -> sails -> mass -> store -> automation -> rings/events.
import { POWER_MARKS } from "./balance.ts";
import { checkAchievements } from "./achievements.ts";
import { automationActive, runShop } from "./automation.ts";
import { checkFactoryMilestones, hint, massRate, powerGen, powerSwarm } from "./economy.ts";
import { pushEvent } from "./events.ts";
import { boostMult, stepFlares } from "./flares.ts";
import type { GameState } from "./state.ts";
import { stepFactories, stepRings } from "./swarm.ts";

export interface TickOptions {
  /** offline catch-up: no flares (except card), hold after ring 11, ring 12 frozen */
  offline?: boolean;
  /** run the automation in this step (offline only every 10 s) */
  automation?: boolean;
}

export const ONLINE_DT = 0.1;
export const OFFLINE_DT = 1;

export function tick(s: GameState, dt: number, opt: TickOptions = {}): void {
  const offline = !!opt.offline;
  if (s.done) {
    s.t += dt;
    return;
  }
  stepFlares(s, offline);
  const Pg = powerGen(s);
  const Ps = powerSwarm(s);
  const P = Pg + Ps;
  const mult = boostMult(s);
  const E0 = s.E;
  const M0 = s.M;
  s.E += P * mult * dt;
  const mr = massRate(s);
  s.M += mr * dt;
  stepFactories(s, dt, P, mult, offline);
  stepRings(s, offline);
  if (opt.automation !== false && automationActive(s)) runShop(s, "auto");

  // measurements for the UI
  const m = s.m;
  m.Pgen = Pg;
  m.Pswarm = Ps;
  m.P = P;
  m.mult = mult;
  m.massRate = mr;
  const k10 = Math.min(1, dt / 10);
  m.flowE += ((s.E - E0) / dt - m.flowE) * k10;
  m.flowM += ((s.M - M0) / dt - m.flowM) * k10;
  let A = 0;
  for (const w of s.swarms) A += w.A;
  if (m.lastA > 0 && A > 0) m.growth += (Math.log(A / m.lastA) / dt - m.growth) * Math.min(1, dt / 30);
  m.lastA = A;

  for (const pm of POWER_MARKS) {
    if (P >= pm.w && !s.marks.includes(pm.id)) {
      s.marks.push(pm.id);
      pushEvent(s.events, { type: "powerMark", id: pm.id, w: pm.w });
    }
  }
  checkFactoryMilestones(s);
  const sec0 = Math.floor(s.t);
  s.t += dt;
  if (!offline) s.meta.totals.playTime += dt;
  if (Math.floor(s.t) !== sec0) {
    // not tied to game time: a slow first frame is caught up offline and would skip a time window
    if (s.phase === 1 && s.run.purchases === 0 && !offline) hint(s, "tap");
    if (s.run.purchases >= 20) hint(s, "drag");
    if (s.queued && s.phase >= 2) hint(s, "queued");
    checkAchievements(s);
  }
}
