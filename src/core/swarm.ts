// Phase changes, factories, replication, sails, rings, final act.
import {
  ACT_INPUT_WINDOW,
  DECAY_PER_MIN,
  FINAL_ACT_S,
  LIFT_E,
  REP_CAP,
  REP_E,
  REP_WORK,
  RING1_MIN,
  RING1_MIN_FILL_BASE,
} from "./balance.ts";
import { applyUpgrade, factoryRate, hint } from "./economy.ts";
import { UPGRADE } from "./balance.ts";
import { pushEvent } from "./events.ts";
import { completeStar } from "./prestige.ts";
import { checkAchievements } from "./achievements.ts";
import { rngRange } from "./rng.ts";
import { bonusOf, has, type GameState, type SwarmState } from "./state.ts";
import type { Phase } from "../render/types.ts";

const NEXT_PROJECT: Record<number, "station" | "moon" | "belt" | "mercury" | null> = {
  1: "station",
  2: "moon",
  3: "belt",
  4: "mercury",
  5: null,
};

export function enterPhase(s: GameState, ph: number): void {
  s.phase = ph;
  s.phaseTimes[ph - 1] = s.t;
  pushEvent(s.events, { type: "phaseChanged", phase: ph as Phase });
  s.queued = s.autoQueue ? NEXT_PROJECT[ph] : null;
  if (ph === 3) hint(s, "mass");
  if (ph === 4 && s.meta.cards.includes("heirloom")) {
    s.F += 10;
    s.nF += 10;
  }
  if (ph === 5) {
    // Mercury orbit unlocks self-replication immediately
    s.rep = true;
    hint(s, "dial");
    if (s.meta.cards.includes("permSwarmControl") && !has(s, "swarmControl")) applyUpgrade(s, UPGRADE.swarmControl);
    for (const w of s.swarms) setupRings(s, w);
  }
}

/** Ring 1 = 10× the area at the start of phase 5 (min 0.1 km²), rings 2..12 split the rest evenly in log. */
export function setupRings(s: GameState, w: SwarmState): void {
  const r1 = Math.max(10 * w.A, RING1_MIN);
  const rq = (w.target / r1) ** (1 / 11);
  w.rings = [];
  for (let k = 0; k < 12; k++) w.rings.push(w.target * rq ** (k - 11));
  w.ringBase = Math.max(w.A, RING1_MIN_FILL_BASE);
  w.tilts = [];
  for (let k = 0; k < 12; k++) w.tilts.push(rngRange(s.rng, -0.9, 0.9));
  w.closed = 0;
  w.ringTimes = [];
}

/** Fill of the ring currently growing, 0..1 (log scale, 03 §3.5) */
export function ringFill(w: SwarmState): number {
  if (!w.rings.length || w.closed >= 12) return w.closed >= 12 ? 1 : 0;
  const lo = w.closed === 0 ? w.ringBase : w.rings[w.closed - 1];
  const hi = w.rings[w.closed];
  if (w.A <= lo) return 0;
  return Math.max(0, Math.min(1, Math.log(w.A / lo) / Math.log(hi / lo)));
}

/** factory share per swarm (binary: dial2 to the companion; a finished swarm gives its share away) */
export function shares(s: GameState): number[] {
  if (s.swarms.length === 1) return [1];
  let c = s.dial2;
  if (s.swarms[1].done) c = 0;
  else if (s.swarms[0].done) c = 1;
  return [1 - c, c];
}

/** idle = no input in the last 60 s (or offline): the swarm waits at ring 11 */
export function idle(s: GameState, offline: boolean): boolean {
  return offline || s.t - s.lastInput > ACT_INPUT_WINDOW;
}

function holdingAt11(s: GameState, offline: boolean): boolean {
  if (s.finalAct || s.phase < 5) return false;
  if (!s.swarms.every((w) => w.closed >= 11)) return false;
  return idle(s, offline);
}

/**
 * Factories step (phase 4 and 5). `mult` = flare boost factor on power, P = power before step.
 */
export function stepFactories(s: GameState, dt: number, P: number, mult: number, offline: boolean): void {
  s.m.sailRate = 0;
  s.m.newFRate = 0;
  s.m.repE = 0;
  s.m.liftE = 0;
  if (s.phase < 4 || s.F <= 0 || s.done) {
    s.m.throttled = false;
    return;
  }
  // offline: ring 12 freezes, and the swarm holds after ring 11 (also online without input)
  if (s.finalAct && offline) return;
  if (holdingAt11(s, offline)) return;
  const fr = factoryRate(s);
  const out = s.F * fr * dt;
  if (s.phase === 4) {
    const need = out * s.rho;
    const k = need > 0 ? Math.min(1, s.M / need) : 0;
    s.M -= need * k;
    s.swarms[0].A += out * k;
    s.m.sailRate = (out * k) / dt;
    return;
  }
  const f = s.rep && !s.finalAct ? s.dial : 0;
  const w = REP_WORK * 0.7 ** s.rk;
  let newF = ((s.F * f * Math.sqrt(bonusOf(s))) / w) * dt;
  let throttled = false;
  if (newF > 0) {
    let needE = newF * REP_E;
    const B = REP_CAP * P * mult * dt;
    if (needE > B) {
      newF = B / REP_E;
      needE = B;
      throttled = true;
    }
    s.E -= needE;
    s.m.repE = needE / dt;
  }
  if (throttled !== s.m.throttled) {
    pushEvent(s.events, { type: "throttled", on: throttled });
    if (throttled) hint(s, "throttled");
  }
  s.m.throttled = throttled;

  const sh = shares(s);
  const sails: number[] = [];
  const ringBoost = s.swarms.length > 1 ? 1 + 0.1 * s.swarms[1].closed : 1;
  for (let i = 0; i < s.swarms.length; i++) {
    const sw = s.swarms[i];
    if (sw.done) {
      sails.push(0);
      continue;
    }
    let a = out * (1 - f) * sh[i] * (i === 0 ? ringBoost : 1);
    if (s.finalAct && sw.actRest > 0) a = Math.min(a, (sw.actRest / FINAL_ACT_S) * dt); // minimum act length 5 min
    // cap BEFORE mining: sails above a ceiling (ring-8 lock, wait at ring 11) are never built, no material is used
    a = Math.min(a, Math.max(0, areaCeiling(s, sw, offline) - sw.A));
    sails.push(a);
  }
  let sailSum = sails.reduce((x, y) => x + y, 0);
  let kg = sailSum * s.rho + newF * w * s.rho;
  const cap = Math.max(0, s.star.src - s.mined);
  let scale = 1;
  if (kg > cap && kg > 0) scale = cap / kg;
  if (s.star.rules.includes("lift") && kg * scale > 0) {
    const afford = Math.max(0, s.E) / LIFT_E;
    if (kg * scale > afford) scale = afford / kg;
  }
  if (scale < 1) {
    for (let i = 0; i < sails.length; i++) sails[i] *= scale;
    newF *= scale;
    sailSum *= scale;
    kg *= scale;
  }
  if (s.star.rules.includes("lift")) {
    s.E -= kg * LIFT_E;
    s.m.liftE = (kg * LIFT_E) / dt;
  }
  s.mined += kg;
  s.F += newF;
  for (let i = 0; i < s.swarms.length; i++) s.swarms[i].A += sails[i];
  s.m.sailRate = sailSum / dt;
  s.m.newFRate = newF / dt;
  // star 6: replicated factories decay while replicating (capped at half of the new ones); material returns
  if (s.star.rules.includes("decay") && s.F > s.nF && s.rep && f > 0) {
    let lost = Math.min(s.F - s.nF, ((s.F * DECAY_PER_MIN) / 60) * dt);
    lost = Math.min(lost, 0.5 * newF);
    s.F -= lost;
    s.mined = Math.max(0, s.mined - lost * w * s.rho);
    s.m.newFRate -= lost / dt;
  }
}

/** star 3 / endless belt: ring 8 closes only with graphene foil */
export function ringLocked8(s: GameState, w: SwarmState): boolean {
  return s.star.rules.includes("belt") && !has(s, "graphene") && w.rings.length > 0;
}

/** Highest area a swarm may reach in this step (target, or just below ring 8 / at ring 11 while waiting). */
export function areaCeiling(s: GameState, w: SwarmState, offline: boolean): number {
  let c = w.target;
  if (!w.rings.length) return c;
  if (ringLocked8(s, w)) c = Math.min(c, w.rings[7] * (1 - 1e-6));
  if (!s.finalAct) {
    // waiting at ring 11: offline / no input, or (binary) the other swarm is not at ring 11 yet
    const others = s.swarms.every((x) => x === w || x.A >= x.rings[10] * (1 - 1e-9));
    if (idle(s, offline) || !others) c = Math.min(c, Math.max(w.A, w.rings[10] * 1.0001));
  }
  return c;
}

/** Ring bookkeeping, final act start, completion. Call after stepFactories. */
export function stepRings(s: GameState, offline: boolean): void {
  if (s.phase < 5 || s.done) return;
  const hold = holdingAt11(s, offline);
  for (let i = 0; i < s.swarms.length; i++) {
    const w = s.swarms[i];
    if (!w.rings.length) continue;
    // star 3: ring 8 closes only with graphene foil (safety net; sails are capped before mining)
    if (ringLocked8(s, w) && w.A >= w.rings[7]) w.A = w.rings[7] * (1 - 1e-6);
    // waiting at ring 11 (offline or no input): never beyond ring 11
    if (hold && w.A > w.rings[10] * 1.0001) w.A = w.rings[10] * 1.0001;
    // a swarm running ahead waits at ring 11 until the act begins
    if (!s.finalAct && w.closed >= 11 && w.A > w.rings[10] * 1.0001 && s.swarms.length > 1 && !s.swarms.every((x) => x.closed >= 11))
      w.A = w.rings[10] * 1.0001;
    while (w.closed < 12 && w.A >= w.rings[w.closed] * (1 - 1e-9)) {
      if (w.closed === 11 && !s.finalAct) break; // ring 12 only in the final act
      w.ringTimes.push(s.t);
      w.closed++;
      s.meta.totals.ringsClosed++;
      pushEvent(s.events, { type: "ringClosed", ring: w.closed, companion: i === 1 ? true : undefined });
      if (w.closed === 1) hint(s, "ring1");
      if (w.closed === 11) hint(s, "ring11");
    }
    if (w.closed >= 12 || w.A >= w.target * (1 - 1e-9)) {
      if (!w.done && s.finalAct) {
        w.A = w.target;
        w.done = true;
        while (w.ringTimes.length < 12) w.ringTimes.push(s.t);
        w.closed = 12;
      }
    }
  }
  // final act: all swarms at ring 11, rest doable with dial 0 in 5 min, and a player present
  if (!s.finalAct && s.swarms.every((w) => w.closed >= 11) && !idle(s, offline)) {
    const fr = factoryRate(s);
    const sh = shares(s);
    const ok = s.swarms.every((w, i) => w.done || s.F * fr * sh[i] * FINAL_ACT_S >= w.target - w.A);
    if (ok) {
      s.finalAct = true;
      s.dial = 0; // the dial visibly drops to 0 % and stays locked
      for (const w of s.swarms) w.actRest = Math.max(1e-30, w.target - w.A);
      pushEvent(s.events, { type: "finalActBegan" });
    }
  }
  if (s.finalAct && s.swarms.every((w) => w.done)) {
    s.done = true;
    completeStar(s);
    checkAchievements(s); // end-of-star achievements (tick returns early once done)
  }
}

/** coverage of a swarm 0..1 */
export function coverage(w: SwarmState): number {
  return Math.min(1, w.A / w.target);
}

export function totalCoverage(s: GameState): number {
  let a = 0,
    t = 0;
  for (const w of s.swarms) {
    a += w.A;
    t += w.target;
  }
  return Math.min(1, a / t);
}
