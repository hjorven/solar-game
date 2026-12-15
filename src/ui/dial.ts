// Replication dial panel (03 §5.3): native range 0-95 step 5, readings, limit line, throttled band.
import { arrangeRing, dialReadings, effEta, goal, ringForecast, setCompanionDial, setDial, sourceLeftCoverage, totalCoverage } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText, toggle, setAttr, clear } from "./dom.ts";
import { area, dur, pct } from "./format.ts";

function rangeEl(label: string, max = 95) {
  const r = h("input", { type: "range", class: "range", min: 0, max, step: 5, "aria-label": label }) as HTMLInputElement;
  const ticks = h("div", { class: "ticks", "aria-hidden": "true" });
  for (let i = 0; i <= max / 5; i++) ticks.append(h("i"));
  return { r, wrap: h("div", { class: "range-wrap" }, ticks, r) };
}

export function createDial(ctx: Ctx) {
  const title = h("h2", null, t("dial.title"));
  const cap = h("span", { class: "caps" }, t("dial.label"));
  const notYet = h("p", { class: "small" }, t("dial.notYet"));
  const big = h("div", { class: "dial-big num" });
  const dblK = h("div", { class: "caps" }, t("dial.double"));
  const dblV = h("div", { class: "v" });
  const { r: range, wrap } = rangeEl(t("dial.label"));
  const endL = h("span", { class: "caps" }, "◂ " + t("dial.sails"));
  const endR = h("span", { class: "caps" }, t("dial.more") + " ▸");
  const minus = h("button", { type: "button", "aria-label": t("dial.minus") }, "−");
  const plus = h("button", { type: "button", "aria-label": t("dial.plus") }, "+");
  const band = h("div", { class: "band warn", role: "status" });
  const locked = h("div", { class: "band", role: "status" });
  const usesK = h("span", { class: "k" }, t("dial.uses"));
  const usesV = h("span");
  const bar = h("div", { class: "bar", "aria-hidden": "true" });
  const fill = h("i", { class: "f" });
  const lift = h("i", { class: "lift" });
  const lim = h("i", { class: "lim" });
  bar.append(fill, lift, lim);
  const limLbl = h("span", null, t("dial.limit"));
  const thrLbl = h("span", { class: "thr" }, t("dial.throttled"));
  const liftRow = h("div", { class: "rd" }, h("span", { class: "k" }, t("dial.lifting")), h("span"));
  const sailsV = h("span");
  const effV = h("span");
  const ringK = h("span", { class: "k" });
  const ringV = h("span");
  const srcK = h("span", { class: "k" });
  const srcV = h("span");
  const srcRow = h("div", { class: "rd src-bar" }, srcK, srcV);
  // binary star: second dial
  const { r: comp, wrap: compWrap } = rangeEl(t("dial.companion"), 100);
  const compV = h("span", { class: "num" });
  const compBox = h("div", null, h("div", { class: "rd" }, h("span", { class: "k" }, t("dial.companion")), compV), compWrap);
  // arrange rings
  const arrangeBody = h("div");
  const arrangeSum = h("summary", null, t("dial.arrange"));
  const arrange = h("details", { class: "arrange" }, arrangeSum, h("p", { class: "small" }, t("dial.arrangeHint")), arrangeBody);
  let arrangeKey = "";

  const body = h(
    "div",
    null,
    h("div", { class: "dial-top" }, big, h("div", { class: "dial-dbl" }, dblK, dblV)),
    wrap,
    h("div", { class: "dial-ends" }, endL, endR),
    h("div", { class: "pm" }, minus, plus),
    band,
    locked,
    h(
      "div",
      { class: "readings" },
      h("div", { class: "rd", style: "border-bottom:0" }, usesK, usesV),
      bar,
      h("div", { class: "bar-labels" }, h("span", { style: "flex:1" }), h("span", { class: "lim-lbl" }, limLbl), h("span", { style: "width:6px" })),
      h("div", { class: "bar-labels" }, h("span"), thrLbl),
      liftRow,
      h("div", { class: "rd" }, h("span", { class: "k" }, t("dial.sailsProduced")), sailsV),
      h("div", { class: "rd" }, h("span", { class: "k" }, t("dial.eff")), effV),
      h("div", { class: "rd" }, ringK, ringV),
      srcRow,
    ),
    compBox,
    arrange,
  );
  const el = h("section", { class: "panel", id: "p-swarm", "aria-label": t("dial.title") }, h("div", { class: "panel-head" }, title, cap), notYet, body);

  const set = (v: number) => {
    if (!ctx.active) return;
    setDial(ctx.s, v);
    update();
  };
  range.addEventListener("input", () => set(Number(range.value) / 100));
  // mouse wheel over the dial sets the dial (not the scene zoom)
  range.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      set(ctx.s.dial + (e.deltaY < 0 ? 0.05 : -0.05));
    },
    { passive: false },
  );
  minus.addEventListener("click", () => set(ctx.s.dial - 0.05));
  plus.addEventListener("click", () => set(ctx.s.dial + 0.05));
  comp.addEventListener("input", () => {
    if (!ctx.active) return;
    setCompanionDial(ctx.s, Number(comp.value) / 100);
    update();
  });

  function buildArrange() {
    const s = ctx.s;
    const w = s.swarms[0];
    const k = w.rings.length + ":" + w.closed;
    if (k === arrangeKey) return;
    arrangeKey = k;
    clear(arrangeBody);
    const n = Math.min(12, w.closed + 1);
    for (let i = 0; i < n; i++) {
      const r = h("input", { type: "range", class: "range", min: -120, max: 120, step: 1, value: Math.round((w.tilts[i] ?? 0) * 100), "aria-label": t("dial.ring", { n: i + 1 }) }) as HTMLInputElement;
      r.addEventListener("input", () => arrangeRing(ctx.s, i, Number(r.value) / 100));
      arrangeBody.append(h("label", { class: "tilt" }, h("span", { style: "width:64px" }, t("dial.ring", { n: i + 1 })), r));
    }
  }

  function update() {
    const s = ctx.s;
    const on = s.phase >= 5 && s.rep;
    notYet.hidden = on;
    body.hidden = !on;
    if (!on) return;
    const v = Math.round(s.dial * 100);
    setText(big, "");
    if (!big.firstChild || big.dataset.v !== String(v)) {
      big.dataset.v = String(v);
      big.textContent = String(v);
      big.append(h("small", null, "%"));
    }
    if (document.activeElement !== range) range.value = String(v);
    range.style.setProperty("--fill", (v / 95) * 100 + "%");
    const rd = dialReadings(s);
    const lockedNow = s.finalAct || s.done;
    range.disabled = lockedNow;
    minus.disabled = plus.disabled = lockedNow;
    setAttr(range, "aria-disabled", lockedNow ? "true" : null);
    setAttr(range, "aria-valuetext", rd.throttled ? t("dial.ariaThrottled", { v }) : t("dial.aria", { v, u: Math.round(rd.repShare * 100) }));
    setText(dblV, Number.isFinite(rd.doubling) ? dur(rd.doubling) : "—");
    setText(usesV, t("dial.ofPower", { p: pct(rd.repShare) }));
    fill.style.width = Math.min(100, rd.repShare * 100) + "%";
    lim.style.left = `calc(${rd.limit * 100}% - 1px)`;
    (limLbl.parentElement!.firstChild as HTMLElement).style.flex = `0 0 calc(${rd.limit * 100}% - 18px)`;
    const isLift = s.star.rules.includes("lift");
    liftRow.hidden = !isLift;
    if (isLift) {
      lift.style.left = Math.min(100, rd.repShare * 100) + "%";
      lift.style.width = Math.min(100 - rd.repShare * 100, rd.liftShare * 100) + "%";
      setText(liftRow.lastChild as HTMLElement, pct(rd.liftShare));
    } else lift.style.width = "0";
    toggle(bar, "throttled", rd.throttled);
    thrLbl.style.visibility = rd.throttled ? "visible" : "hidden";
    band.hidden = !rd.throttled || lockedNow;
    setText(band, t("dial.band"));
    locked.hidden = !lockedNow;
    setText(locked, t("dial.locked"));
    setText(sailsV, area(rd.sailRate) + "/s");
    setText(effV, t("dial.effv", { e: pct(effEta(s), 1) }));
    const f = ringForecast(s, 0);
    if (s.star.rules.includes("belt") && s.swarms[0].closed === 7 && !s.owned.includes("graphene")) {
      setText(ringK, t("dial.ringIn", { n: 8 }));
      setText(ringV, t("dial.locked8"));
    } else if (f.ring && !s.finalAct) {
      setText(ringK, t(f.settling ? "dial.ring" : "dial.ringIn", { n: f.ring }));
      setText(ringV, f.settling ? t("dial.settling") : f.seconds === null ? "—" : "≈ " + dur(f.seconds));
    } else if (s.finalAct) {
      // same remaining time as the goal plaque (UI review 22)
      const g = goal(s);
      setText(ringK, t("dial.finalLeft"));
      setText(ringV, g.kind === "finalAct" ? "≈ " + dur(g.seconds) : "—");
    } else {
      setText(ringK, t("hud.coverage"));
      setText(ringV, pct(totalCoverage(s), 1));
    }
    dblK.parentElement!.hidden = lockedNow;
    const left = sourceLeftCoverage(s);
    setText(srcK, t("dial.left", { src: t("src." + s.star.srcName) }));
    setText(srcV, t("dial.leftv", { p: pct(left) }));
    toggle(srcRow, "warn", s.star.rules.includes("belt") && left < 1.5);
    srcV.classList.toggle("acc", s.star.rules.includes("belt") && left < 1.5);
    compBox.hidden = s.swarms.length < 2;
    if (s.swarms.length > 1) {
      if (document.activeElement !== comp) comp.value = String(Math.round(s.dial2 * 100));
      comp.disabled = lockedNow;
      comp.style.setProperty("--fill", s.dial2 * 100 + "%");
      setText(compV, pct(s.dial2));
    }
    if (arrange.open) buildArrange();
  }
  arrange.addEventListener("toggle", () => {
    arrangeKey = "";
    if (arrange.open) buildArrange();
  });

  return {
    el,
    update,
    relabel() {
      setText(title, t("dial.title"));
      setText(cap, t("dial.label"));
      setText(notYet, t("dial.notYet"));
      setText(dblK, t("dial.double"));
      setText(endL, "◂ " + t("dial.sails"));
      setText(endR, t("dial.more") + " ▸");
      setText(usesK, t("dial.uses"));
      setText(limLbl, t("dial.limit"));
      setText(thrLbl, t("dial.throttled"));
      setText(arrangeSum, t("dial.arrange"));
      update();
    },
    blink() {
      bar.classList.remove("blink");
      void bar.offsetWidth;
      bar.classList.add("blink");
    },
    focus() {
      range.focus();
    },
    range,
  };
}
