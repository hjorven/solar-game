// Goal row (plan 2.4, 2.6): one goal, one raster bar, one time. Like an order slip: tag, title, value, time;
// 4-px bar along the bottom edge. Stamps (APPROVED, DONE) land on it for 1.2 s.
import { t } from "../i18n/i18n.ts";
import type { GoalView } from "../story/types.ts";
import { h, setText, toggle } from "./dom.ts";
import { dur, energy, mass, power as fmtW } from "./format.ts";

/** pure formatting, also used by tests */
export function goalParts(g: GoalView): { title: string; value: string; time: string } {
  const vals: string[] = [];
  if (g.cost?.e) vals.push(energy(g.cost.e));
  if (g.cost?.m) vals.push(mass(g.cost.m));
  if (g.markW !== undefined) vals.push(fmtW(g.markW));
  // orders and other goals without a value still show how far along they are
  if (!vals.length && g.kind !== "action" && g.kind !== "flare" && g.progress > 0) vals.push(Math.floor(Math.min(1, g.progress) * 100) + " %");
  let time = "";
  if (g.timeLeft !== undefined && g.timeLeft !== null) time = dur(Math.ceil(g.timeLeft));
  else if (g.eta === null || g.eta === undefined) time = "";
  else if (!Number.isFinite(g.eta)) time = "—";
  else if (g.eta <= 0) time = t("time.now");
  else time = dur(g.eta);
  return { title: g.title, value: vals.join(" + "), time };
}

export function createGoalRow(onTap: () => void) {
  const tag = h("span", { class: "gt" });
  const title = h("span", { class: "gn" });
  const value = h("span", { class: "gv" });
  const time = h("span", { class: "ge" });
  // visible button where the row itself is the action (review: "Launch seed" looked like plain text)
  const go = h("span", { class: "gk", "aria-hidden": "true" });
  go.hidden = true;
  const fill = h("i");
  const bar = h("div", { class: "gb", "aria-hidden": "true" }, fill);
  const stampEl = h("div", { class: "stamp", "aria-hidden": "true" });
  stampEl.hidden = true;
  const el = h("div", { class: "goalrow", role: "status" }, h("div", { class: "gl" }, tag, title, value, time, go), bar, stampEl);
  el.addEventListener("click", onTap);
  let stampTimer = 0;
  let wide = false;
  let shownP = 0;
  let pKey = "";

  return {
    el,
    setWide(on: boolean) {
      wide = on;
    },
    set(g: GoalView) {
      const p = goalParts(g);
      const isOrder = g.kind === "order";
      tag.hidden = !(isOrder && wide);
      setText(tag, t("goal.order"));
      setText(title, p.title);
      setText(value, p.value);
      value.hidden = !p.value;
      setText(time, p.time);
      time.hidden = !p.time;
      // the bar follows savings, eases back instead of jumping (spending)
      const key = g.kind + g.title;
      const target = Math.max(0, Math.min(1, g.progress || 0));
      if (key !== pKey) {
        pKey = key;
        shownP = target;
      } else shownP = target >= shownP ? target : shownP + (target - shownP) * 0.1;
      fill.style.width = (Math.round(shownP * 50) * 2) + "%";
      const reached = target >= 1 && (g.kind === "buy" || g.kind === "project" || g.kind === "order" || g.kind === "travel");
      toggle(el, "reached", reached);
      toggle(el, "flare", g.kind === "flare");
      const act = g.kind === "travel" ? t("goal.btnOpen") : g.kind === "flare" ? t("goal.btnCatch") : "";
      go.hidden = !act;
      setText(go, act);
      el.setAttribute("aria-label", t("ui.goalAria", { t: [p.title, p.value, p.time].filter(Boolean).join(", ") }));
    },
    stamp(text: string) {
      clearTimeout(stampTimer);
      stampEl.textContent = text;
      stampEl.hidden = false;
      stampEl.classList.remove("go");
      void stampEl.offsetWidth;
      stampEl.classList.add("go");
      stampTimer = window.setTimeout(() => (stampEl.hidden = true), 1200);
    },
  };
}

export type GoalRow = ReturnType<typeof createGoalRow>;
