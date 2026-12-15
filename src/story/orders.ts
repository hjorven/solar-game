// Ines' small orders in the goal row (plan 2.6). No number bonus: the reward is the thanks line, the stamp and the log.
import { count, currentProject, projectCost, timeToAfford, type BuildingId, type GameState } from "../core/index.ts";
import type { GameEvent } from "../core/events.ts";
import type { Lang, OrderState } from "./types.ts";

export interface OrderDef {
  id: string;
  phase: 3 | 4;
  /** goal row title, at most 24 characters (test) */
  en: string;
  de: string;
  need: { kind: "count"; building: BuildingId; n: number } | { kind: "flare" };
}

export const ORDERS: OrderDef[] = [
  { id: "o.rovers", phase: 3, en: "10 rovers", de: "10 Rover", need: { kind: "count", building: "rover", n: 10 } },
  { id: "o.flare3", phase: 3, en: "Catch a flare", de: "Fang eine Eruption", need: { kind: "flare" } },
  { id: "o.drivers", phase: 3, en: "3 mass drivers", de: "3 Massentreiber", need: { kind: "count", building: "driver", n: 3 } },
  { id: "o.plants", phase: 3, en: "5 lunar plants", de: "5 Mondkraftwerke", need: { kind: "count", building: "plant", n: 5 } },
  { id: "o.tugs", phase: 4, en: "8 ore tugs", de: "8 Erzschlepper", need: { kind: "count", building: "tug", n: 8 } },
  { id: "o.foundry", phase: 4, en: "5 foundries", de: "5 Segelfabriken", need: { kind: "count", building: "foundry", n: 5 } },
  { id: "o.calib", phase: 4, en: "3 calibration stations", de: "3 Kalibrierstationen", need: { kind: "count", building: "calib", n: 3 } },
  { id: "o.flare4", phase: 4, en: "Catch a flare", de: "Fang eine Eruption", need: { kind: "flare" } },
];
const BY_ID = new Map(ORDERS.map((o) => [o.id, o]));
export function orderDef(id: string): OrderDef | undefined {
  return BY_ID.get(id);
}

/** game seconds between a finished order and the next one */
export const ORDER_GAP_S = 30;
/** an order is only given "between projects": the current project is further away than this */
export const ORDER_PROJECT_MIN_S = 60;

export function orderTitle(o: OrderDef, lang: Lang): string {
  return lang === "de" ? o.de : o.en;
}

/** progress 0..1 of an active order */
export function orderProgress(s: GameState, o: OrderDef): number {
  if (o.need.kind === "flare") return 0;
  return Math.min(1, count(s, o.need.building) / o.need.n);
}

function met(s: GameState, o: OrderDef): boolean {
  return o.need.kind === "count" && count(s, o.need.building) >= o.need.n;
}

/** seconds until the current project is affordable (Infinity = not soon), 0 if none */
export function projectEta(s: GameState): number {
  const p = currentProject(s);
  if (!p) return Infinity;
  const c = projectCost(p);
  return timeToAfford(s, c.E, c.M);
}

/**
 * One step of the order book. Mutates `orders`. Returns the id of an order finished in this step, or null.
 * Orders run on star 1 only, from flag ordersOpen, in phases 3 and 4, at most one at a time.
 */
export function stepOrders(s: GameState, orders: OrderState[], events: readonly GameEvent[], open: boolean, memo: { lastDoneT: number }): string | null {
  const active = orders.find((o) => !o.done);
  if (active) {
    const def = BY_ID.get(active.id);
    if (!def || s.phase > 4) {
      // phase 5 reached with an open order: it lapses quietly
      orders.splice(orders.indexOf(active), 1);
      return null;
    }
    let done = met(s, def);
    if (!done && def.need.kind === "flare") done = events.some((e) => e.type === "flareCaught");
    if (done) {
      active.done = true;
      memo.lastDoneT = s.t;
      return active.id;
    }
    return null;
  }
  if (!open || s.starN !== 1 || s.phase < 3 || s.phase > 4 || s.finalAct) return null;
  if (s.t - memo.lastDoneT < ORDER_GAP_S) return null;
  if (projectEta(s) < ORDER_PROJECT_MIN_S) return null;
  for (const def of ORDERS) {
    if (def.phase !== s.phase) continue;
    if (orders.some((o) => o.id === def.id)) continue;
    if (met(s, def)) continue; // already done by the player: not an order any more
    orders.push({ id: def.id, givenT: s.t, done: false });
    return null;
  }
  return null;
}
