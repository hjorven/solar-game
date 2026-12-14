// Stars tab: star chart, starseeds, cards, best times, achievements, statistics with a small power graph.
import { ACHIEVEMENTS, cardPointsFree, bonusOf, STARS } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText, clear } from "./dom.ts";
import { clock, dur, int, power } from "./format.ts";

// power history (UI side, per run), sampled every 30 s of run time
const HKEY = "solarsails.hist.v1";
let hist: { seed: number; star: number; p: [number, number][] } = { seed: -1, star: -1, p: [] };
try {
  hist = JSON.parse(localStorage.getItem(HKEY) ?? "") ?? hist;
} catch {
  /* none */
}
export function sampleHistory(ctx: Ctx): void {
  const s = ctx.s;
  if (hist.seed !== s.seed || hist.star !== s.starN) hist = { seed: s.seed, star: s.starN, p: [] };
  const last = hist.p[hist.p.length - 1];
  if (last && s.t - last[0] < 30) return;
  hist.p.push([s.t, s.m.P]);
  if (hist.p.length > 400) hist.p = hist.p.filter((_, i) => i % 2 === 0);
  try {
    localStorage.setItem(HKEY, JSON.stringify(hist));
  } catch {
    /* ignore */
  }
}

function graph(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "graph");
  svg.setAttribute("viewBox", "0 0 300 90");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const pts = hist.p.filter((x) => x[1] > 0);
  if (pts.length >= 2) {
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const l0 = Math.log10(Math.max(1, pts[0][1]));
    const l1 = Math.max(l0 + 1, Math.log10(pts[pts.length - 1][1]));
    const d = pts.map(([tt, p], i) => `${i ? "L" : "M"}${(((tt - t0) / Math.max(1, t1 - t0)) * 298 + 1).toFixed(1)},${(88 - ((Math.log10(p) - l0) / (l1 - l0)) * 84).toFixed(1)}`).join("");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "var(--accent)");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("vector-effect", "non-scaling-stroke");
    svg.append(path);
  }
  const base = document.createElementNS(ns, "line");
  base.setAttribute("x1", "0");
  base.setAttribute("x2", "300");
  base.setAttribute("y1", "89");
  base.setAttribute("y2", "89");
  base.setAttribute("stroke", "var(--line)");
  svg.append(base);
  return svg;
}

export function createStars(ctx: Ctx) {
  const title = h("h2", null, t("stars.title"));
  const cap = h("span", { class: "caps" });
  const body = h("div");
  const el = h("section", { class: "panel", id: "p-stars", "aria-label": t("stars.title") }, h("div", { class: "panel-head" }, title, cap), body);
  let key = "";
  const live: { run?: HTMLElement; play?: HTMLElement; graph?: HTMLElement } = {};

  function rebuild() {
    const s = ctx.s;
    const m = s.meta;
    clear(body);
    const map = h("div", { class: "starmap", role: "list" });
    for (let i = 1; i <= 7; i++) {
      const doneS = m.starsDone >= i;
      const cur = s.starN === i;
      map.append(h("div", { class: (doneS ? "done" : "") + (cur ? " cur" : ""), role: "listitem", title: t("star." + i), "aria-label": t("star." + i) + (doneS ? " ✓" : "") }, String(i)));
    }
    body.append(h("h3", { class: "caps" }, t("stars.map")), map);
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.seeds")), h("span", null, `${int(m.seeds)} · ${t("stars.bonus", { b: bonusOf(s).toFixed(1) })}`)));
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.rule")), h("span", { style: "text-align:right" }, t("star.rule." + s.starN))));
    if (m.cards.length || cardPointsFree(m) > 0) {
      body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.cards")), h("span", { style: "text-align:right" }, m.cards.map((c) => t("card." + c)).join(", ") || "—")));
      body.append(h("p", { class: "small" }, t("stars.points", { n: cardPointsFree(m) })));
    }
    if (m.starsDone === 0 && m.endlessDone === 0) body.append(h("p", { class: "small" }, t("stars.empty")));
    // best times
    const best = Object.entries(m.best);
    if (best.length) {
      body.append(h("h3", { class: "caps" }, t("stars.best")));
      for (const [k, v] of best) body.append(h("div", { class: "rd" }, h("span", { class: "k" }, k === "endless" ? t("star.0") : t("star." + k)), h("span", null, dur(v))));
    }
    // stats
    body.append(h("h3", { class: "caps" }, t("stars.stats")));
    live.run = h("span");
    live.play = h("span");
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.runTime")), live.run));
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.playTime")), live.play));
    const tot = m.totals;
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.purchases")), h("span", null, int(tot.purchases))));
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.flares")), h("span", null, int(tot.flares))));
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.taps")), h("span", null, int(tot.taps))));
    body.append(h("div", { class: "rd" }, h("span", { class: "k" }, t("stars.powerGraph")), h("span", null, power(s.m.P))));
    live.graph = h("div");
    live.graph.append(graph());
    body.append(live.graph);
    // achievements
    const got = new Set(m.achievements);
    body.append(h("h3", { class: "caps" }, `${t("stars.ach")} · ${t("stars.achCount", { n: got.size, m: ACHIEVEMENTS.length })}`));
    const grid = h("div", { class: "ach" });
    for (const a of ACHIEVEMENTS) grid.append(h("div", { class: got.has(a.id) ? "got" : "" }, (got.has(a.id) ? "✓ " : "") + t("ach." + a.id), h("span", null, t("ach." + a.id + ".d"))));
    body.append(grid);
  }

  function update(force = false) {
    const s = ctx.s;
    setText(cap, s.starN ? t("hud.star", { n: s.starN, name: t("star." + s.starN) }) : t("hud.starEndless", { name: t("star.0") }));
    const k = [s.starN, s.meta.starsDone, s.meta.seeds, s.meta.cards.join(), s.meta.achievements.length, Object.keys(s.meta.best).length, Math.floor(s.t / 30)].join("|");
    if (force || k !== key) {
      key = k;
      if (el.isConnected && !el.closest("[hidden]")) rebuild();
    }
    if (live.run) setText(live.run, clock(s.t));
    if (live.play) setText(live.play, dur(s.meta.totals.playTime));
  }
  void STARS;
  return {
    el,
    update,
    relabel() {
      setText(title, t("stars.title"));
      key = "";
      update(true);
    },
    refresh() {
      key = "";
      update(true);
    },
  };
}
