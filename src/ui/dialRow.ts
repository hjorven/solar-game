// Replication dial as one 48-px row (plan 3.1, phase 5): "COPY 45 %" left, slider, "SAILS" right.
// The full dial with readings stays in the sheet tab "Swarm".
import { setDial } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText } from "./dom.ts";

export function createDialRow(ctx: Ctx) {
  const val = h("span", { class: "dv" });
  const range = h("input", { type: "range", min: 0, max: 95, step: 5, class: "range", "aria-label": t("dial.label") }) as HTMLInputElement;
  const right = h("span", { class: "dr" });
  const left = h("span", { class: "dl" });
  const el = h("div", { class: "dialrow" }, h("span", { class: "dlw" }, left, val), range, right);
  range.addEventListener("input", () => {
    if (!ctx.active) return;
    setDial(ctx.s, Number(range.value) / 100);
    update();
  });
  function update() {
    const s = ctx.s;
    const v = Math.round(s.dial * 100);
    if (document.activeElement !== range) range.value = String(v);
    range.disabled = s.finalAct || s.done || !s.rep;
    range.style.setProperty("--fill", v / 0.95 + "%");
    setText(left, t("dial.row").toUpperCase() + " ");
    setText(val, v + " %");
    setText(right, t("dial.rowSails").toUpperCase());
  }
  return { el, update };
}
