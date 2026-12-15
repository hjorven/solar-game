// Test player against the real core (port of the goal-oriented strategy in sim_stufe4.py).
import { REP_CAP, REP_E } from "../src/core/balance.ts";
import { catchFlare, noteInput, setCompanionDial, setDial, tap } from "../src/core/commands.ts";
import { powerGen, powerSwarm, factoryRate } from "../src/core/economy.ts";
import { flareVisible } from "../src/core/flares.ts";
import { runShop } from "../src/core/automation.ts";
import { bonusOf, emptyMeta, newGame, type CardId, type GameState } from "../src/core/state.ts";
import { tick } from "../src/core/tick.ts";

export type Profile = "active" | "casual" | "daily";
export type Policy = "fix" | "speed";

export interface RunOptions {
  star?: number;
  /** total starseeds before this star (bonus = 1 + 0.1 × seeds) */
  seeds?: number;
  profile?: Profile;
  policy?: Policy;
  /** fixed dial (fix) or the "speed" threshold (speed, default 0.99) */
  dial?: number;
  /** binary star: companion share */
  dial2?: number;
  dt?: number;
  tmax?: number;
  cards?: CardId[];
  seed?: number;
  /** campaign stars already wrapped (automation 1+2 kept); default star-1 */
  starsDone?: number;
  /** while away: automation runs every n seconds (game: 10) */
  autoEvery?: number;
  /** override the visit interval of casual / daily (s) */
  visitEvery?: number;
}

export interface RunResult {
  t: number;
  done: boolean;
  phases: number[];
  rings: number[];
  companionRings: number[];
  mined: number;
  actStart: number | null;
  actLen: number | null;
  maxPause: number;
  pauses: { at: number; len: number }[];
  purchases: number;
  F: number;
  state: GameState;
}

/** "speed" rule of thumb: dial so that replication stays just under the limit (sim policy=speed, n=50) */
export function speedDial(s: GameState, fFix = 0.99): number {
  const n = 50;
  const x = (fFix ** -n - 1) ** (1 / n);
  const B = REP_CAP * (powerGen(s) + powerSwarm(s));
  const w = 120 * 0.7 ** s.rk;
  let f = Math.min(0.95, Math.round((x * B * w) / Math.max(s.F * Math.sqrt(bonusOf(s)) * REP_E, 1e-9) / 0.05) * 0.05);
  f = Math.max(0.05, f);
  return f;
}

export function play(o: RunOptions = {}): RunResult {
  const star = o.star ?? 1;
  const meta = emptyMeta();
  meta.seeds = o.seeds ?? 0;
  meta.starsDone = o.starsDone ?? (star === 0 ? 7 : star - 1);
  meta.cards = o.cards ?? [];
  const s = newGame({ seed: o.seed ?? 12345, star, meta, flareMode: "fixed" });
  const dt = o.dt ?? 1;
  const tmax = o.tmax ?? 40 * 3600;
  const profile = o.profile ?? "active";
  const policy = o.policy ?? "fix";
  const dial = o.dial ?? 0.65;
  let actUntil = profile === "active" ? Infinity : profile === "casual" ? 600 : 1200;
  const visit = o.visitEvery ?? (profile === "daily" ? 3 * 3600 : 600);
  const buys: number[] = [];
  let actStart: number | null = null;
  let step = 0;
  while (s.t < tmax && !s.done) {
    const t = s.t;
    const sec = Math.round(t * 1000) / 1000;
    const onVisit = profile !== "active" && Math.abs(sec / visit - Math.round(sec / visit)) < 1e-9 && Math.abs(sec - Math.round(sec)) < 1e-9;
    const active = t < actUntil || onVisit;
    if (active) {
      noteInput(s);
      if (t < 1200) {
        const taps = Math.round(3 * dt);
        for (let i = 0; i < taps; i++) tap(s);
      }
    }
    tick(s, dt, { offline: !active, automation: active || step % Math.max(1, Math.round((o.autoEvery ?? 10) / dt)) === 0 });
    step++;
    if (active) {
      if (flareVisible(s)) catchFlare(s);
      if (s.rep && !s.finalAct) {
        if (policy === "fix") setDial(s, dial);
        else setDial(s, speedDial(s, o.dial ?? 0.99));
        if (s.swarms.length > 1) setCompanionDial(s, o.dial2 ?? 0.25);
      }
      runShop(s, "player");
      // stay for the final act after ring 11 (like the sim)
      if (profile !== "active" && s.phase >= 5 && s.swarms.every((w) => w.closed >= 11) && actUntil < s.t) actUntil = s.t + 900;
    }
    for (const e of s.events) {
      if (e.type === "purchase" || e.type === "upgrade" || e.type === "project") buys.push(s.t);
      else if (e.type === "finalActBegan") actStart = s.t;
    }
    s.events.length = 0;
  }
  const pauses: { at: number; len: number }[] = [];
  let maxPause = 0;
  for (let i = 1; i < buys.length; i++) {
    const g = buys[i] - buys[i - 1];
    if (g > maxPause) maxPause = g;
    if (g >= 180) pauses.push({ at: buys[i - 1], len: g });
  }
  return {
    t: s.t,
    done: s.done,
    phases: s.phaseTimes,
    rings: s.swarms[0].ringTimes,
    companionRings: s.swarms[1]?.ringTimes ?? [],
    mined: s.mined / s.star.src,
    actStart,
    actLen: actStart !== null && s.done ? s.t - actStart : null,
    maxPause,
    pauses,
    purchases: buys.length,
    F: s.F,
    state: s,
  };
}

export { factoryRate };
