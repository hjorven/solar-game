// The always visible goal row (plan 2.4, 2.6, 2.7). Title without numbers, values structured for the UI.
import { buildingCost, flareLeft, flareVisible, goal as coreGoal, type GameState } from "../core/index.ts";
import type { GoalView, Lang, StoryFlag } from "./types.ts";
import { MARKS, markProgress, nextMarkIndex } from "./marks.ts";
import { orderDef, orderProgress, orderTitle, ORDER_PROJECT_MIN_S } from "./orders.ts";
import { i18n } from "./text.ts";

const T: Record<string, [string, string]> = {
  unfold: ["Unfold the panel", "Paneel ausklappen"],
  cell: ["Buy a solar cell", "Kaufe eine Solarzelle"],
  flare: ["Catch the flare", "Fang die Eruption"],
  ring: ["Ring", "Ring"],
  finalAct: ["Final act", "Schlussakt"],
  wrapped: ["Star wrapped", "Stern umhüllt"],
  travel: ["Launch seed", "Saat starten"],
};
const tr = (k: string, lang: Lang) => T[k][lang === "de" ? 1 : 0];

export interface GoalCtx {
  unfolded: boolean;
  skipIntro: boolean;
  flags: ReadonlySet<StoryFlag>;
  /** active order id, or null */
  order: string | null;
  /** order finished recently: shown at 100 % for the stamp */
  orderDone: { id: string; at: number } | null;
  /** ghost outline visible (highlight target for the project) */
  ghost: boolean;
  nowMs: number;
  lang: Lang;
}

/** how long a finished order stays in the goal row at 100 % (stamp "DONE", plan 2.6) */
export const ORDER_STAMP_MS = 1500;

function markGoal(s: GameState, lang: Lang): GoalView {
  const P = s.m.P;
  const i = Math.min(nextMarkIndex(P), MARKS.length - 1);
  const m = MARKS[i];
  return { kind: "mark", title: lang === "de" ? m.de : m.en, markW: m.w, progress: markProgress(P, i), eta: null, target: null };
}

function orderGoal(s: GameState, id: string, lang: Lang, done: boolean): GoalView | null {
  const def = orderDef(id);
  if (!def) return null;
  const target = def.need.kind === "count" ? ({ kind: "dock", id: def.need.building } as const) : null;
  return { kind: "order", title: orderTitle(def, lang), progress: done ? 1 : orderProgress(s, def), eta: null, target };
}

export function computeGoal(s: GameState, c: GoalCtx): GoalView {
  const lang = c.lang;
  if (!c.unfolded) return { kind: "action", title: tr("unfold", lang), progress: 0, eta: null, target: { kind: "panel" } };
  if (s.done) {
    const travel = c.flags.has("starWrapped") || (s.wrap !== null && s.t - s.wrap.time >= 12);
    return travel
      ? { kind: "travel", title: tr("travel", lang), progress: 1, eta: 0, target: null }
      : { kind: "finalAct", title: tr("wrapped", lang), progress: 1, eta: 0, target: null };
  }
  if (flareVisible(s)) return { kind: "flare", title: tr("flare", lang), progress: 0, eta: null, timeLeft: flareLeft(s), target: { kind: "flare" } };
  if (c.orderDone && c.nowMs - c.orderDone.at < ORDER_STAMP_MS) {
    const g = orderGoal(s, c.orderDone.id, lang, true);
    if (g) return g;
  }
  // phase 1 tutorial: first cell, then the marks until the station outline appears
  if (s.phase === 1 && !c.skipIntro) {
    if (s.gen.cell <= 1 && s.run.purchases === 0) {
      const c = buildingCost(s, "cell", 1).E;
      return { kind: "buy", title: tr("cell", lang), cost: { e: c }, progress: Math.min(1, s.E / c), eta: s.m.flowE > 0 ? Math.max(0, (c - s.E) / s.m.flowE) : null, target: { kind: "dock", id: "cell" } };
    }
    if (!c.flags.has("stationGhost") && s.m.P < 1e3) return markGoal(s, lang);
  }
  const g = coreGoal(s);
  if (g.kind === "project") {
    if (c.order && g.seconds > ORDER_PROJECT_MIN_S / 2) {
      const o = orderGoal(s, c.order, lang, false);
      if (o) return o;
    }
    const cE = g.costE + (g.needs === "thinFilm" ? 3e10 : 0);
    // the next mark in between, when it is close (power within a factor 3) and the project is far
    const ni = nextMarkIndex(s.m.P);
    // (an unknown time, NaN or Infinity, counts as far)
    // without a known time ("—" in the goal row) a mark up to 30 times away is the better target (play test)
    const reach = Number.isFinite(g.seconds) ? 3 : 30;
    if (ni < MARKS.length && s.m.P * reach >= MARKS[ni].w && !(g.seconds <= 120) && s.phase >= 2) return markGoal(s, lang);
    const prog = Math.min(cE > 0 ? s.E / cE : 1, g.costM > 0 ? s.M / g.costM : 1);
    return {
      kind: "project",
      title: i18n(`p.${g.id}`, lang) ?? g.id,
      cost: g.costM > 0 ? { e: cE, m: g.costM } : { e: cE },
      progress: Math.max(0, Math.min(1, prog)),
      eta: Number.isNaN(g.seconds) ? null : g.seconds,
      target: c.ghost ? { kind: "ghost" } : null,
    };
  }
  if (g.kind === "finalAct") return { kind: "finalAct", title: tr("finalAct", lang), progress: g.coverage, eta: Number.isFinite(g.seconds) ? g.seconds : null, target: null };
  if (g.kind === "ring") {
    return { kind: "ring", title: `${tr("ring", lang)} ${g.ring}`, progress: g.fill, eta: g.seconds, target: null };
  }
  return { kind: "travel", title: tr("travel", lang), progress: 1, eta: 0, target: null };
}
