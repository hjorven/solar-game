// What the UI shows while no story layer feeds it (before the lead wires src/story in step 2, and as a safe default):
// everything of the current phase unlocked, goal and power scale derived from the core.
import { buildingCost, flareLeft, goal as coreGoal, power, timeToAfford, type GameState } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { GoalView, ScaleMark, ScaleView, StoryOutput, UiUnlock } from "../story/types.ts";

/** marks of the power scale (plan 2.4) */
export const SCALE_MARKS: { id: string; w: number }[] = [
  { id: "nightlight", w: 1 },
  { id: "lamp", w: 10 },
  { id: "fridge", w: 100 },
  { id: "house", w: 1e3 },
  { id: "street", w: 1e4 },
  { id: "village", w: 1e5 },
  { id: "mw", w: 1e6 },
  { id: "town", w: 1e7 },
  { id: "city", w: 1e9 },
  { id: "country", w: 1e11 },
  { id: "humanity", w: 1.9e13 },
  { id: "earthSun", w: 1.74e17 },
  { id: "halfSun", w: 1.9e26 },
  { id: "sun", w: 3.8e26 },
];
export const ANCHORS = ["humanity", "sun"];
const HUMANITY_W = 1.9e13;

export function deriveScale(P: number): ScaleView {
  const label = (id: string) => t("scale." + id);
  const reached = SCALE_MARKS.filter((m) => m.w <= P);
  const open = SCALE_MARKS.filter((m) => m.w > P);
  const nextTwo = open.slice(0, 2);
  const shown = new Set([...reached.map((m) => m.id), ...nextTwo.map((m) => m.id), ...ANCHORS]);
  const marks: ScaleMark[] = SCALE_MARKS.filter((m) => shown.has(m.id)).map((m) => ({ ...m, label: label(m.id) }));
  const hidden = SCALE_MARKS.filter((m) => !shown.has(m.id)).map((m) => m.id);
  const nx = open[0];
  return { powerW: P, marks, hidden, next: nx ? { ...nx, label: label(nx.id) } : null, k: P >= HUMANITY_W ? (Math.log10(P) - 6) / 10 : null };
}

export function deriveUnlocks(s: GameState, panelOpen = true): Set<UiUnlock> {
  const u = new Set<UiUnlock>(["menu"]);
  if (!panelOpen) return u;
  for (const k of ["hud.energy", "scale", "goal", "dock", "offer"] as UiUnlock[]) u.add(k);
  if (s.run.purchases > 0 || s.phase > 1 || s.meta.starsDone > 0) u.add("hud.power");
  if (s.phase >= 2) for (const k of ["more", "amount", "tab.projects", "tab.log"] as UiUnlock[]) u.add(k);
  if (s.auto >= 1) u.add("auto");
  if (s.phase >= 3) u.add("hud.mass");
  if (s.phase >= 4 || s.meta.starsDone > 0) u.add("hud.earth");
  if (s.phase >= 5) {
    u.add("tab.swarm");
    u.add("dial");
  }
  if (s.meta.starsDone + s.meta.endlessDone > 0 || s.done) u.add("tab.stars");
  if (power(s) >= HUMANITY_W) u.add("kardashev");
  return u;
}

const logProgress = (P: number, from: number, to: number) => Math.max(0, Math.min(1, Math.log10(Math.max(P, 1e-9) / from) / Math.log10(to / from)));

export function deriveGoal(s: GameState): GoalView {
  const P = power(s) * s.m.mult;
  if (s.done) return { kind: "travel", title: t("goal.travelShort"), progress: 1, eta: null, target: null };
  const fl = flareLeft(s);
  if (fl > 0) return { kind: "flare", title: t("goal.flare"), progress: fl / 12, eta: null, timeLeft: fl, target: { kind: "flare" } };
  const g = coreGoal(s);
  if (g.kind === "project") {
    if (s.phase === 1 && s.run.purchases === 0) {
      const c = buildingCost(s, "cell", 1).E;
      return { kind: "buy", title: t("goal.firstCell"), cost: { e: c }, progress: s.E / c, eta: timeToAfford(s, c), target: { kind: "dock", id: "cell" } };
    }
    // a nearer power mark first while the phase project is far away (plan 2.4)
    if (s.phase <= 2 && (g.seconds ?? Infinity) > 120) {
      const prev = [...SCALE_MARKS].reverse().find((m) => m.w <= P);
      const next = SCALE_MARKS.find((m) => m.w > P);
      if (next && next.w <= 1e5)
        return { kind: "mark", title: t("scale." + next.id), markW: next.w, progress: logProgress(P, prev ? prev.w : 0.1, next.w), eta: null, target: null };
    }
    const cE = g.costE;
    const cM = g.costM;
    const prog = Math.min(s.E / cE, cM > 0 ? s.M / cM : 1);
    return { kind: "project", title: t("p." + g.id), cost: { e: cE, m: cM || undefined }, progress: prog, eta: g.seconds, target: { kind: "offer", id: g.id } };
  }
  if (g.kind === "ring") return { kind: "ring", title: t("goal.ringUnknown", { n: g.ring || 1 }), progress: g.fill, eta: g.settling ? null : g.seconds, target: null };
  if (g.kind === "finalAct") return { kind: "finalAct", title: t("goal.finalAct", { p: Math.round(g.coverage * 1000) / 10 + " %" }), progress: g.coverage, eta: g.seconds, target: null };
  return { kind: "travel", title: t("goal.travelShort"), progress: 1, eta: null, target: null };
}

export function deriveOutput(s: GameState): StoryOutput {
  const P = power(s) * s.m.mult;
  return {
    line: null,
    logNotice: null,
    unlocks: deriveUnlocks(s),
    goal: deriveGoal(s),
    scale: deriveScale(P),
    scene: { panelOpen: true, earthLights: Math.max(0, Math.min(1, Math.log10(Math.max(P, 1)) / Math.log10(HUMANITY_W))), beam: P >= 5, ghost: null, ghostFill: 0, highlight: null, creditsT: null },
    credits: null,
    clockRunning: true,
  };
}
