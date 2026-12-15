// Build list (03 §5.2): name, count, output, next milestone, buy button with amount and cost.
import {
  BUILDINGS,
  BUILDING,
  buy,
  buildingCost,
  count,
  maxAffordable,
  milestoneMult,
  timeToAfford,
  bonusOf,
  factoryRate,
  type BuildingId,
  type GameState,
} from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Ctx, QtyChoice } from "./ctx.ts";
import { h, setText, toggle, setAttr, clear } from "./dom.ts";
import { area, energy, mass, power, dur, int } from "./format.ts";
import { attachInfo } from "./infoCard.ts";

const NEXT_MS = (n: number) => (n < 10 ? 10 : n < 25 ? 25 : n < 50 ? 50 : n < 100 ? 100 : Math.floor(n / 50) * 50 + 50);

/** automation level that buys this building (and whether it is on) */
export function automated(ctx: Ctx, id: BuildingId): boolean {
  const s = ctx.s;
  const b = BUILDING[id];
  const on = (l: number) => s.auto >= l && s.autoOn[l - 1];
  if (b.kind === "gen") return on(2) || (on(1) && b.phase === 1);
  return on(3);
}

export function outputEach(ctx: Ctx, id: BuildingId): string {
  const s = ctx.s;
  const b = BUILDING[id];
  const n = Math.max(1, count(s, id));
  if (b.kind === "gen") return power(b.out * milestoneMult(count(s, id)) * s.emul * bonusOf(s));
  if (b.kind === "mass") return mass(b.out * milestoneMult(count(s, id)) * s.mmul * bonusOf(s)) + "/s";
  if (b.kind === "foundry") return area(factoryRate(s)) + "/s";
  void n;
  return "+5 %";
}

interface RowRefs {
  id: BuildingId;
  row: HTMLElement;
  n: HTMLElement;
  sub: HTMLElement;
  btn: HTMLButtonElement;
  q: HTMLElement;
  c: HTMLElement;
  c2: HTMLElement;
}

export function createBuildList(ctx: Ctx) {
  const qtyBtns: HTMLButtonElement[] = [];
  const qtyBar = h("div", { class: "qty", role: "group", "aria-label": t("qty.label") });
  const choices: QtyChoice[] = [1, 10, 100, "max"];
  for (const q of choices) {
    const b = h("button", { type: "button", "aria-pressed": String(ctx.qty === q) }, q === "max" ? t("qty.max") : "×" + q);
    b.addEventListener("click", () => {
      ctx.qty = q;
      update();
    });
    qtyBtns.push(b);
    qtyBar.append(b);
  }
  const title = h("h2", null, t("build.title"));
  const phaseLbl = h("span", { class: "caps" });
  const rowsEl = h("div", { class: "rows" });
  const el = h("section", { class: "panel", id: "p-build", "aria-label": t("build.title") }, h("div", { class: "panel-head build-head" }, title, phaseLbl, qtyBar), rowsEl);
  let key: string | null = null;
  let expanded = false;
  let refs: RowRefs[] = [];
  /** visible (keyboard 1-7 order) */
  let order: BuildingId[] = [];

  function visibleIds(): { shown: BuildingId[]; folded: BuildingId[] } {
    const s = ctx.s;
    const vis = BUILDINGS.filter((b) => b.phase <= s.phase).sort((a, b) => b.phase - a.phase);
    const shown: BuildingId[] = [];
    const folded: BuildingId[] = [];
    for (const b of vis) {
      if (b.phase < s.phase && automated(ctx, b.id) && !expanded) folded.push(b.id);
      else shown.push(b.id);
    }
    return { shown, folded };
  }

  function rebuild(shown: BuildingId[], folded: BuildingId[]) {
    clear(rowsEl);
    refs = [];
    for (const id of shown) {
      const n = h("span", { class: "n num" });
      const sub = h("div", { class: "sub" });
      const q = h("span", { class: "q" });
      const c = h("span", { class: "c" });
      const c2 = h("span", { class: "c" });
      const btn = h("button", { type: "button", class: "buy" }, q, c, c2);
      const row = h("div", { class: "row", "data-id": id }, h("div", { class: "info" }, h("div", { class: "name" }, t("b." + id), n), sub), btn);
      btn.addEventListener("click", () => doBuy(id, ctx.qty, btn));
      attachInfo(ctx, row, id);
      rowsEl.append(row);
      refs.push({ id, row, n, sub, btn, q, c, c2 });
    }
    const maxPh = Math.max(0, ...folded.map((id) => BUILDING[id].phase));
    if (folded.length || expanded) {
      const lbl = expanded ? t("build.hide") : t(maxPh <= 1 ? "build.collapsed1" : "build.collapsed", { n: maxPh, k: folded.length });
      const b = h("button", { type: "button", class: "collapsed", "aria-expanded": String(expanded) }, h("span", null, (expanded ? "▾ " : "▸ ") + lbl), h("span", { class: "dot" }, expanded ? "" : t("build.auto") + " ●"));
      b.addEventListener("click", () => {
        expanded = !expanded;
        key = null;
        update();
      });
      if (expanded || folded.length) rowsEl.append(b);
    }
    // teaser: the first building of the next phase, greyed out (UI review: "something desirable just out of reach")
    const s = ctx.s;
    const next = s.phase < 4 ? BUILDINGS.find((b) => b.phase === s.phase + 1) : undefined;
    if (next) {
      const row = h("div", { class: "row locked", "aria-hidden": "true" }, h("div", { class: "info" }, h("div", { class: "name" }, t("b." + next.id))), h("span", { class: "lk" }, t("build.locked", { n: next.phase })));
      rowsEl.append(row);
    }
  }

  function doBuy(id: BuildingId, q: QtyChoice, btn: HTMLElement): number {
    const s = ctx.s;
    if (!ctx.active) return 0;
    const k = buy(s, id, q === "max" ? "max" : q);
    if (k > 0) {
      ctx.audio.pluck();
      vibrate(8, ctx.settings.vibration);
      btn.classList.remove("press");
      void (btn as HTMLElement).offsetWidth;
      btn.classList.add("press");
      setTimeout(() => btn.classList.remove("press"), 120);
      ctx.flyFrom(btn);
      update();
    }
    return k;
  }

  function update() {
    const s = ctx.s;
    qtyBtns.forEach((b, i) => setAttr(b, "aria-pressed", String(choices[i] === ctx.qty)));
    setText(phaseLbl, t("build.phase", { n: s.phase, name: t("phase." + s.phase) }));
    const { shown, folded } = visibleIds();
    const k = shown.join() + "|" + folded.join() + "|" + expanded;
    if (k !== key) {
      key = k;
      rebuild(shown, folded);
    }
    order = shown;
    for (const r of refs) {
      const n = count(s, r.id);
      setText(r.n, int(n));
      const b = BUILDING[r.id];
      const parts = [r.id === "foundry" ? t("b.foundry.out", { v: outputEach(ctx, r.id) }) : r.id === "calib" ? t("b.calib.out") : t("build.each", { v: outputEach(ctx, r.id) })];
      if (b.milestones) parts.push(t("build.ms", { n: NEXT_MS(n) }));
      if (automated(ctx, r.id)) parts.push(t("build.auto"));
      // keep numbers with their units ("1.00 W", "×2 at 10") and bind "·" to the word before it
      setText(r.sub, parts.map((x) => x.replace(/(\d|×\d+) /g, "$1\u00a0").replace(/ (at|bei|je|each) /g, "\u00a0$1\u00a0")).join("\u00a0· "));
      let kq = ctx.qty === "max" ? maxAffordable(s, r.id) : ctx.qty;
      const showK = Math.max(1, kq);
      const c = buildingCost(s, r.id, showK);
      const ok = (ctx.qty === "max" ? kq > 0 : true) && c.E <= s.E && c.M <= s.M;
      toggle(r.btn, "off", !ok);
      setText(r.q, ok ? "+" + int(showK) : waitText(waitFor(s, c.E, c.M)));
      setText(r.c, energy(c.E));
      setText(r.c2, c.M > 0 ? mass(c.M) : "");
      r.c2.hidden = c.M <= 0;
      const costTxt = `${energy(c.E)}${c.M > 0 ? ", " + mass(c.M) : ""}`;
      setAttr(r.btn, "aria-label", ok ? `${t("build.buy")} ${int(showK)} ${t("b." + r.id)}, ${costTxt}` : t("build.ariaWait", { name: `${int(showK)} ${t("b." + r.id)}`, t: waitText(waitFor(s, c.E, c.M)), cost: costTxt }));
      setAttr(r.btn, "aria-disabled", String(!ok));
    }
  }

  return {
    el,
    update,
    relabel() {
      setText(title, t("build.title"));
      qtyBtns[3].textContent = t("qty.max");
      setAttr(qtyBar, "aria-label", t("qty.label"));
      key = null;
      update();
    },
    /** keyboard: buy the i-th visible building */
    buyIndex(i: number, times10: boolean) {
      const id = order[i];
      if (!id) return;
      const r = refs.find((x) => x.id === id);
      doBuy(id, times10 ? 10 : ctx.qty, r?.btn ?? el);
    },
    flash(id: string) {
      const r = refs.find((x) => x.id === id);
      if (r) {
        r.row.classList.remove("flash");
        void r.row.offsetWidth;
        r.row.classList.add("flash");
      }
    },
    cycleQty() {
      const i = choices.indexOf(ctx.qty);
      ctx.qty = choices[(i + 1) % choices.length];
      update();
    },
  };
}

/** like timeToAfford, but falls back to gross income while automation eats the net flow */
export function waitFor(s: GameState, costE: number, costM = 0): number {
  const net = timeToAfford(s, costE, costM);
  if (Number.isFinite(net)) return net;
  const rE = s.m.flowE > 0 ? s.m.flowE : s.m.P;
  const rM = s.m.flowM > 0 ? s.m.flowM : s.m.massRate;
  const tE = costE <= s.E ? 0 : rE > 0 ? (costE - s.E) / rE : Infinity;
  const tM = costM <= s.M ? 0 : rM > 0 ? (costM - s.M) / rM : Infinity;
  return Math.max(tE, tM);
}

export function waitText(sec: number): string {
  if (sec <= 0) return t("time.now");
  if (!Number.isFinite(sec)) return t("time.never");
  if (sec > 3600) return t("time.over1h");
  return t("time.in", { t: dur(sec) });
}
