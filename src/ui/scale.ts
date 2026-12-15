// Power scale (plan 2.4, 4.2): vertical log ladder at the right scene edge, 1 W at the bottom, 10^27 W at the top.
// Phone (28 px): ticks, pointer, anchors as 2-px cross bars with one letter. From tablet on (40 px) the visible
// marks carry their names to the left. pointer-events: none (zoom buttons inside it are the only exception).
import { lang, t } from "../i18n/i18n.ts";
import type { ScaleView } from "../story/types.ts";
import { h, setText, toggle, clear } from "./dom.ts";
import { power as fmtW } from "./format.ts";
import { ANCHORS, SCALE_MARKS } from "./storyFallback.ts";

const DECADES = 27;

export function createScale() {
  const rail = h("div", { class: "scale-rail" });
  const ticks = h("div", { class: "scale-ticks", "aria-hidden": "true" });
  const marksEl = h("div", { class: "scale-marks", "aria-hidden": "true" });
  const ptr = h("div", { class: "scale-ptr", "aria-hidden": "true" });
  const kEl = h("div", { class: "scale-k" });
  const zoom = h("div", { class: "scale-zoom" });
  rail.append(ticks, marksEl, ptr, kEl);
  const el = h("div", { class: "scale", role: "img" }, rail, zoom);
  for (let d = 0; d <= DECADES; d++) ticks.append(h("i", { style: `bottom:${(d / DECADES) * 100}%` }));

  let key = "";
  let lastReached = 0;
  let flashT = 0;

  function y(w: number) {
    return (Math.max(0, Math.min(DECADES, Math.log10(Math.max(1, w)))) / DECADES) * 100;
  }

  return {
    el,
    rail,
    zoom,
    set(v: ScaleView, wide: boolean, showK: boolean) {
      toggle(el, "wide", wide);
      const reached = v.marks.filter((m) => m.w <= v.powerW).length;
      const k = el.clientHeight + "|" + v.marks.map((m) => m.id).join() + "|" + v.hidden.join() + "|" + wide + "|" + reached + "|" + v.marks.map((m) => m.label).join();
      if (k !== key) {
        key = k;
        clear(marksEl);
        const all = [...v.marks.map((m) => ({ ...m, hidden: false })), ...SCALE_MARKS.filter((m) => v.hidden.includes(m.id)).map((m) => ({ ...m, label: "?", hidden: true }))];
        // labels need about 16 px: anchors first, then the next mark, then the rest from the top; a label that
        // would touch one already placed keeps only its tick
        const px = (el.clientHeight || 600) / 100;
        const rank = (m: (typeof all)[number]) => (ANCHORS.includes(m.id) ? 0 : v.next?.id === m.id ? 1 : m.hidden ? 3 : 2);
        const placed: number[] = [];
        const showLabel = new Set<string>();
        for (const m of [...all].sort((a, b) => rank(a) - rank(b) || b.w - a.w)) {
          if (placed.some((p) => Math.abs(p - y(m.w)) * px < 16) && rank(m) > 0) continue;
          placed.push(y(m.w));
          showLabel.add(m.id);
        }
        for (const m of all) {
          const anchor = ANCHORS.includes(m.id);
          const got = m.w <= v.powerW;
          const cls = "sm" + (anchor ? " anchor" : "") + (got ? " got" : "") + (m.hidden ? " unk" : "") + (v.next?.id === m.id ? " next" : "");
          let lbl = anchor && !wide ? t(`scale.${m.id}.letter`) : wide ? (m.hidden ? "?" : m.label) : "";
          if (wide && !showLabel.has(m.id)) lbl = "";
          marksEl.append(h("div", { class: cls, style: `bottom:${y(m.w)}%` }, lbl ? h("span", null, lbl) : null));
        }
        if (reached > lastReached && lastReached > 0) flashT = performance.now();
        lastReached = reached;
      }
      ptr.style.bottom = y(v.powerW) + "%";
      const since = performance.now() - flashT;
      // a new mark: the ladder inverts twice (2 x 2 steps of 80 ms)
      toggle(el, "inv", since < 320 && Math.floor(since / 80) % 2 === 0);
      kEl.hidden = !(showK && v.k !== null);
      if (v.k !== null) setText(kEl, "K " + v.k.toFixed(2).replace(".", lang() === "de" ? "," : "."));
      el.setAttribute("aria-label", t("scale.aria", { p: fmtW(v.powerW), m: v.next ? v.next.label + " " + fmtW(v.next.w) : "–" }));
    },
  };
}

export type Scale = ReturnType<typeof createScale>;
