// Dock (plan 3.1, 4.2): buy instruments as form fields. Short name top left, price large, "+6 W" or count.
// Affordable = ink inverted; not affordable = dashed frame with a raster fill from the left by the share affordable.
import { BUILDING, BUILDINGS, buildingCost, buy, count, maxAffordable, milestoneMult, type BuildingId, type GameState } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText, toggle, setAttr } from "./dom.ts";
import { energy, int, mass } from "./format.ts";
import { outputEach } from "./buildList.ts";
import { icon } from "./icons.ts";

/** value per price for ranking (same unit within a kind) */
function ratio(s: GameState, id: BuildingId): number {
  const b = BUILDING[id];
  const c = buildingCost(s, id, 1);
  return (b.out * milestoneMult(count(s, id) + 1)) / Math.max(1, c.E + c.M * 1e4);
}

/** which buildings sit in the dock: the best value of the current phase; phase 3 and 4: slot 3 is the best mass building */
export function dockIds(s: GameState, slots: number): BuildingId[] {
  const vis = BUILDINGS.filter((b) => b.phase <= s.phase);
  if (s.phase === 1) {
    const ids: BuildingId[] = ["cell"];
    if (s.E >= 60 || count(s, "wing") > 0 || s.meta.starsDone > 0) ids.push("wing");
    if (s.E >= 750 || count(s, "smallsat") > 0 || s.meta.starsDone > 0) ids.push("smallsat");
    return ids.slice(0, slots);
  }
  const best = (kind: string, n: number, not: BuildingId[] = []) =>
    vis
      .filter((b) => b.kind === kind && !not.includes(b.id))
      .sort((a, b) => ratio(s, b.id) - ratio(s, a.id))
      .slice(0, n)
      .map((b) => b.id);
  let ids: BuildingId[];
  if (s.phase === 2) ids = best("gen", slots);
  else if (s.phase === 3) ids = [...best("gen", slots - 1), ...best("mass", 1)];
  else if (s.phase === 4) ids = slots >= 4 ? [...best("gen", 1), ...best("mass", 1), "foundry", "calib"] : [...best("gen", 1), ...best("mass", 1), "foundry"];
  else ids = slots >= 4 ? ["foundry", "calib", ...best("mass", 1), ...best("gen", 1)] : ["foundry", "calib", ...best("mass", 1)];
  // stable order: as in the build list
  const order = BUILDINGS.map((b) => b.id);
  return ids.slice(0, slots).sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

interface Slot {
  btn: HTMLButtonElement;
  name: HTMLElement;
  price: HTMLElement;
  meta: HTMLElement;
  fill: HTMLElement;
  id: BuildingId | null;
}

export function createDock(ctx: Ctx, onMore: () => void) {
  const el = h("div", { class: "dock" });
  const slots: Slot[] = [];
  for (let i = 0; i < 4; i++) {
    const name = h("span", { class: "dn" });
    const price = h("span", { class: "dp" });
    const meta = h("span", { class: "dm" });
    const fill = h("i", { class: "fill", "aria-hidden": "true" });
    const btn = h("button", { type: "button", class: "buyf dbtn" }, fill, h("span", { class: "bl" }, name, price, meta));
    const slot: Slot = { btn, name, price, meta, fill, id: null };
    btn.addEventListener("click", () => {
      if (slot.id) doBuy(slot);
    });
    slots.push(slot);
    el.append(btn);
  }
  const moreBtn = h("button", { type: "button", class: "more-btn" }, icon("more"), h("span", null, ""));
  moreBtn.addEventListener("click", onMore);
  el.append(moreBtn);
  let n = 3;

  function qty(id: BuildingId): number {
    const q = ctx.qty;
    if (q === "max") return Math.max(1, maxAffordable(ctx.s, id));
    return q;
  }

  function doBuy(slot: Slot): number {
    if (!ctx.active || !slot.id) return 0;
    const q = ctx.qty;
    const k = buy(ctx.s, slot.id, q === "max" ? "max" : q);
    if (k > 0) {
      ctx.audio.pluck();
      vibrate(8, ctx.settings.vibration);
      slot.btn.classList.remove("press");
      void slot.btn.offsetWidth;
      slot.btn.classList.add("press");
      setTimeout(() => slot.btn.classList.remove("press"), 160);
      update();
    }
    return k;
  }

  function update() {
    const s = ctx.s;
    const ids = dockIds(s, n);
    slots.forEach((sl, i) => {
      const id = i < n ? (ids[i] ?? null) : null;
      sl.id = id;
      sl.btn.hidden = i >= n;
      toggle(sl.btn, "empty", !id);
      sl.btn.disabled = !id;
      if (!id) {
        setText(sl.name, "");
        setText(sl.price, "");
        setText(sl.meta, "");
        sl.fill.style.width = "0";
        setAttr(sl.btn, "aria-label", null);
        return;
      }
      const k = qty(id);
      const c = buildingCost(s, id, k);
      const share = Math.min(1, c.E > 0 ? s.E / c.E : 1, c.M > 0 ? s.M / c.M : 1);
      const ok = share >= 1;
      const have = count(s, id);
      setText(sl.name, t("b." + id + ".short") + (k > 1 ? ` ×${k}` : ""));
      setText(sl.price, c.M > 0 && c.E < 1 ? mass(c.M) : energy(c.E));
      setText(sl.meta, have > 0 ? "×" + int(have) : "+" + outputEach(ctx, id));
      toggle(sl.btn, "ok", ok);
      toggle(sl.btn, "off", !ok);
      sl.fill.style.width = ok ? "0" : Math.floor(share * 25) * 4 + "%";
      sl.btn.dataset.id = id;
      setAttr(sl.btn, "aria-label", t("ui.dockAria", { name: t("b." + id), cost: c.M > 0 ? `${energy(c.E)} + ${mass(c.M)}` : energy(c.E), n: int(have) }));
    });
    setText(moreBtn.lastElementChild!, t("ui.more"));
    setAttr(moreBtn, "aria-label", t("ui.moreAria"));
  }

  return {
    el,
    moreBtn,
    setSlots(count: number, more: boolean, moreOn: boolean) {
      n = count;
      moreBtn.hidden = !more || !moreOn;
      toggle(el, "has-more", more);
    },
    update,
    /** keys 1..n */
    buyIndex(i: number) {
      const sl = slots[i];
      if (sl && sl.id && !sl.btn.hidden) doBuy(sl);
    },
    ids: () => slots.filter((x) => x.id && !x.btn.hidden).map((x) => x.id!),
  };
}

export type Dock = ReturnType<typeof createDock>;
