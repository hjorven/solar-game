// Launch sheet (plan 2.7, K1): star change as a form of the console, not a modal.
// KEEPS / GOES / NEW, the star chart with its cards, a large stamp button "LAUNCH SEED". Never starts by itself.
import type { GameState } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import { h, clear } from "./dom.ts";
import { dur, pct } from "./format.ts";

const CARDS = ["quickStart", "permSwarmControl", "flareCatcher", "longAbsence", "heirloom", "lightFoil", "ringMaster", "stardust"];

export function createLaunchSheet(onTravel: (card?: string) => void, onLater: () => void, onChart: () => void) {
  const el = h("section", { class: "panel launch", id: "p-launch" });
  let card: string | undefined;

  function render(s: GameState) {
    clear(el);
    card = undefined;
    const m = s.meta;
    const nextStars = s.starN === 0 ? m.starsDone : Math.max(m.starsDone, s.starN);
    const after = { starsDone: nextStars, endlessDone: m.endlessDone + (s.starN === 0 ? 1 : 0) };
    const freePts = after.starsDone + after.endlessDone + Math.floor(m.achievements.length / 10) - m.cards.length;
    const nextN = s.starN === 0 || s.starN >= 7 ? 0 : s.starN + 1;
    const starName = s.starN ? t("hud.star", { n: s.starN, name: t("star." + s.starN) }) : t("star.0");
    const seeds = s.wrap?.seeds ?? 0;
    const ref = s.star.refMin;

    const col = (head: string, items: (string | HTMLElement)[], cls = "") =>
      h("div", { class: "lcol " + cls }, h("h3", { class: "stencil" }, head), h("ul", null, ...items.map((x) => h("li", null, x))));

    const newItems: (string | HTMLElement)[] = [];
    if (s.starN === 0) newItems.push(t("prestige.gain.endless"));
    else {
      newItems.push(h("b", { class: "big" }, t("launch.seeds", { n: seeds })));
      newItems.push(t("prestige.gain.base"));
      if (s.wrap) newItems.push(s.wrap.speedBonus > 0 ? t("prestige.gain.speed", { n: s.wrap.speedBonus, p: pct((ref * 60 - s.wrap.time) / (ref * 60)) }) : t("prestige.gain.noSpeed", { t: dur(ref * 60) }));
      newItems.push(t("launch.effect"));
    }
    newItems.push(h("span", { class: "nx" }, t("launch.nextStar", { name: t("star." + nextN) })));
    newItems.push(h("span", { class: "muted" }, t("star.rule." + nextN)));

    const head = h(
      "div",
      { class: "lhead" },
      h("h2", { class: "stencil" }, t("launch.title")),
      h("div", { class: "caps" }, `${t("launch.form", { n: String(Math.max(1, s.starN || 0)).padStart(2, "0") })} · ${starName}${s.wrap ? " · " + t("prestige.time", { t: dur(s.wrap.time) }) : ""}`),
    );
    const cols = h(
      "div",
      { class: "lcols" },
      col(t("launch.keeps"), [t("prestige.keep.seeds", { n: m.seeds }), t("prestige.keep.chart"), t("prestige.keep.ach"), t("launch.keep.auto")]),
      col(t("launch.goes"), [t("launch.go.buildings"), t("launch.go.energy"), t("launch.go.projects"), t("launch.go.auto")]),
      col(t("launch.new"), newItems, "new"),
    );
    // star chart
    const chart = h("div", { class: "lchart" }, h("h3", { class: "stencil" }, t("launch.chart")), h("p", { class: "small" }, freePts > 0 ? t("launch.points", { n: freePts }) : t("prestige.cardNone")));
    if (freePts > 0) {
      const grid = h("div", { class: "cards" });
      const btns: HTMLButtonElement[] = [];
      for (const c of CARDS) {
        if (m.cards.includes(c as never)) continue;
        const b = h("button", { type: "button", class: "card", "aria-pressed": "false" }, h("b", null, t("card." + c)), h("span", null, t("card." + c + ".d")));
        b.addEventListener("click", () => {
          card = card === c ? undefined : c;
          btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b && card === c)));
        });
        btns.push(b);
        grid.append(b);
      }
      chart.append(grid);
    }
    const go = h("button", { type: "button", class: "stamp-btn", disabled: !s.done }, t("launch.go"));
    const later = h("button", { type: "button", class: "btn" }, t("prestige.later"));
    go.addEventListener("click", () => onTravel(card));
    later.addEventListener("click", onLater);
    el.append(head, cols, chart, h("div", { class: "lgo" }, go, later));
    onChart();
  }

  return { el, render };
}
