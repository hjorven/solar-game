// Absence: recompute in 1-s steps, automation only every 10 s, in slices of a few ms per frame.
import { OFFLINE_MAX, OFFLINE_MAX_CARD, PROJECTS, UPGRADE } from "./balance.ts";
import type { GameEvent } from "./events.ts";
import type { GameState } from "./state.ts";
import { OFFLINE_DT, tick } from "./tick.ts";

export interface OfflineSummary {
  seconds: number;
  /** requested seconds before capping */
  requested: number;
  /** the 8 h (24 h with the card) limit cut the absence short */
  capped: boolean;
  E: number;
  M: number;
  area: number;
  dE: number;
  dM: number;
  dArea: number;
  factories: number;
  projects: string[];
  upgrades: string[];
  rings: number;
  /** buildings bought (all kinds, from state differences) */
  purchases: number;
  phaseChanged: boolean;
  /** replication was throttled at the end (offline this wastes time) */
  throttled: boolean;
  /** swarm waits at ring 11 for the player (final act needs you) */
  heldAt11: boolean;
}

export interface OfflineJob {
  total: number;
  done: number;
  readonly finished: boolean;
  /** run until budgetMs used up; returns true when finished */
  step(budgetMs: number): boolean;
  /** run to the end */
  runAll(): void;
  summary(): OfflineSummary;
}

export function offlineCap(s: GameState): number {
  return s.meta.cards.includes("longAbsence") ? OFFLINE_MAX_CARD : OFFLINE_MAX;
}

const area = (s: GameState) => s.swarms.reduce((a, w) => a + w.A, 0);
const buildings = (s: GameState) =>
  Object.values(s.gen).reduce((a, b) => a + b, 0) + Object.values(s.mass).reduce((a, b) => a + b, 0) + s.nF + s.kal;

/** events kept while catching up (the rest would only flood the queue: purchases, taps, flare noise) */
const KEEP = new Set<GameEvent["type"]>([
  "phaseChanged",
  "ringClosed",
  "project",
  "upgrade",
  "powerMark",
  "achievement",
  "hint",
  "factoryMilestone",
  "flareCaught",
  "finalActBegan",
  "starWrapped",
]);

export function startOffline(s: GameState, seconds: number): OfflineJob {
  const requested = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const span = Math.min(requested, offlineCap(s));
  const total = Math.floor(span);
  const frac = span - total; // remainder < 1 s, run as one short step at the end
  const start = {
    E: s.E,
    M: s.M,
    area: area(s),
    F: s.F,
    phase: s.phase,
    rings: s.swarms.reduce((a, w) => a + w.closed, 0),
    owned: new Set(s.owned),
    buildings: buildings(s),
  };
  let done = 0;
  let fracDone = frac <= 1e-9;
  const one = () => {
    const n0 = s.events.length;
    tick(s, OFFLINE_DT, { offline: true, automation: done % 10 === 0 });
    // compact: drop noisy events produced offline instead of buffering them
    if (s.events.length > n0) {
      const kept = s.events.slice(n0).filter((e) => KEEP.has(e.type));
      s.events.length = n0;
      for (const e of kept) s.events.push(e);
    }
    done++;
  };
  const finishFrac = () => {
    if (fracDone) return;
    fracDone = true;
    tick(s, frac, { offline: true, automation: true });
  };
  const job: OfflineJob = {
    total,
    get done() {
      return done;
    },
    set done(v: number) {
      done = v;
    },
    get finished() {
      return done >= total && fracDone;
    },
    step(budgetMs: number) {
      const t0 = performance.now();
      while (done < total) {
        for (let i = 0; i < 50 && done < total; i++) one();
        if (performance.now() - t0 >= budgetMs) break;
      }
      if (done >= total) finishFrac();
      return done >= total;
    },
    runAll() {
      while (done < total) one();
      finishFrac();
    },
    summary() {
      const a = area(s);
      const projects = s.owned.filter((id) => !start.owned.has(id) && PROJECTS.some((p) => p.id === id));
      const upgrades = s.owned.filter((id) => !start.owned.has(id) && !!UPGRADE[id]);
      return {
        seconds: span,
        requested,
        capped: requested > span + 1e-6,
        E: s.E,
        M: s.M,
        area: a,
        dE: s.E - start.E,
        dM: s.M - start.M,
        dArea: a - start.area,
        factories: s.F - start.F,
        projects,
        upgrades,
        rings: s.swarms.reduce((x, w) => x + w.closed, 0) - start.rings,
        purchases: buildings(s) - start.buildings,
        phaseChanged: s.phase !== start.phase,
        throttled: s.m.throttled,
        heldAt11: s.phase >= 5 && !s.finalAct && !s.done && s.swarms.every((w) => w.closed >= 11),
      };
    },
  };
  return job;
}
