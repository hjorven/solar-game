// Absence: recompute in 1-s steps, automation only every 10 s, in slices of a few ms per frame.
import { OFFLINE_MAX, OFFLINE_MAX_CARD } from "./balance.ts";
import type { GameEvent } from "./events.ts";
import type { GameState } from "./state.ts";
import { OFFLINE_DT, tick } from "./tick.ts";

export interface OfflineSummary {
  seconds: number;
  /** requested seconds before capping */
  requested: number;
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
  purchases: number;
  phaseChanged: boolean;
  /** replication was throttled at the end (offline this wastes time) */
  throttled: boolean;
  /** swarm waited at ring 11 */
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

export function startOffline(s: GameState, seconds: number): OfflineJob {
  const requested = seconds;
  const total = Math.floor(Math.max(0, Math.min(Number.isFinite(seconds) ? seconds : 0, offlineCap(s))));
  const start = { E: s.E, M: s.M, area: area(s), F: s.F, phase: s.phase, rings: s.swarms.reduce((a, w) => a + w.closed, 0) };
  const projects: string[] = [];
  const upgrades: string[] = [];
  let purchases = 0;
  let done = 0;
  const collect = (from: number) => {
    const ev: GameEvent[] = s.events;
    for (let i = from; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === "project") projects.push(e.id);
      else if (e.type === "upgrade") upgrades.push(e.id);
      else if (e.type === "purchase") purchases++;
    }
  };
  const one = () => {
    const n0 = s.events.length;
    tick(s, OFFLINE_DT, { offline: true, automation: done % 10 === 0 });
    collect(Math.min(n0, s.events.length));
    done++;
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
      return done >= total;
    },
    step(budgetMs: number) {
      const t0 = performance.now();
      while (done < total) {
        for (let i = 0; i < 50 && done < total; i++) one();
        if (performance.now() - t0 >= budgetMs) break;
      }
      return done >= total;
    },
    runAll() {
      while (done < total) one();
    },
    summary() {
      const a = area(s);
      return {
        seconds: total,
        requested,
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
        purchases,
        phaseChanged: s.phase !== start.phase,
        throttled: s.m.throttled,
        heldAt11: s.phase >= 5 && !s.finalAct && s.swarms.every((w) => w.closed >= 11),
      };
    },
  };
  return job;
}
