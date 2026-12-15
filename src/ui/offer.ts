// Offer strip (plan 3.1): one upgrade or project at a time: name, effect, price, buy button 96 x 48.
// It appears when the energy reaches half the price and stays until it is bought.
import { PROJECTS, UPGRADES_EARLY, UPGRADE, buy, currentProject, projectCost, upgradeCost, type GameState } from "../core/index.ts";
import { nextP5Upgrade } from "../core/economy.ts";
import { t } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText, toggle } from "./dom.ts";
import { energy, mass } from "./format.ts";

export interface OfferItem {
  id: string;
  kind: "upgrade" | "project";
  e: number;
  m: number;
}

function candidates(s: GameState): OfferItem[] {
  if (s.finalAct || s.done) return [];
  const out: OfferItem[] = [];
  const p = currentProject(s);
  if (p) {
    const def = PROJECTS.find((x) => x.id === p)!;
    if (!def.requires || s.owned.includes(def.requires)) {
      const c = projectCost(p);
      out.push({ id: p, kind: "project", e: c.E, m: c.M });
    }
  }
  for (const u of UPGRADES_EARLY) if (u.phase <= s.phase && !s.owned.includes(u.id)) out.push({ id: u.id, kind: "upgrade", e: upgradeCost(s, u), m: u.costM });
  const n5 = s.phase >= 5 ? nextP5Upgrade(s) : null;
  if (n5) out.push({ id: n5.id, kind: "upgrade", e: upgradeCost(s, n5), m: 0 });
  return out;
}

const owned = (s: GameState, id: string) => s.owned.includes(id);

export function createOffer(ctx: Ctx, onBought: (id: string) => void) {
  const name = h("div", { class: "on" });
  const eff = h("div", { class: "oe" });
  const price = h("span", { class: "op" });
  const fill = h("i", { class: "fill", "aria-hidden": "true" });
  const btn = h("button", { type: "button", class: "buyf obtn" }, fill, h("span", { class: "bl" }, price));
  const el = h("div", { class: "offer" }, h("div", { class: "oi" }, name, eff), btn);
  let cur: OfferItem | null = null;

  btn.addEventListener("click", () => {
    if (!cur || !ctx.active) return;
    const id = cur.id;
    if (buy(ctx.s, id) > 0) {
      ctx.audio.pluck();
      vibrate(8, ctx.settings.vibration);
      btn.classList.add("press");
      setTimeout(() => btn.classList.remove("press"), 160);
      cur = null;
      onBought(id);
    }
  });

  return {
    el,
    /** decide which item is offered (sticky until bought). Returns whether the strip is needed */
    pick(s: GameState): boolean {
      if (cur && owned(s, cur.id)) cur = null;
      const list = candidates(s);
      if (cur) {
        const fresh = list.find((x) => x.id === cur!.id);
        if (fresh) cur = fresh;
        else cur = null;
      }
      if (!cur) {
        const best = list.filter((x) => s.E >= 0.5 * x.e && (x.m === 0 || s.M >= 0.5 * x.m)).sort((a, b) => a.e - b.e)[0];
        cur = best ?? null;
      }
      return !!cur;
    },
    current: () => cur,
    update() {
      const s = ctx.s;
      if (!cur) return;
      const up = !!UPGRADE[cur.id];
      setText(name, up ? t("u." + cur.id) : t("p." + cur.id));
      setText(eff, up ? t("u." + cur.id + ".d") : t("p." + cur.id + ".d"));
      setText(price, cur.m ? `${energy(cur.e)} + ${mass(cur.m)}` : energy(cur.e));
      const share = Math.min(1, s.E / cur.e, cur.m ? s.M / cur.m : 1);
      const ok = share >= 1;
      toggle(btn, "ok", ok);
      toggle(btn, "off", !ok);
      fill.style.width = ok ? "0" : Math.floor(share * 50) * 2 + "%";
      btn.setAttribute("aria-label", `${name.textContent}, ${price.textContent}`);
    },
  };
}

export type Offer = ReturnType<typeof createOffer>;
