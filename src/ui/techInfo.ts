// Tech info (plan 5.1 point 8, T15) and ?debug=layout (plan 5.4 point 0): what the scene reports about itself
// plus the measured layout values, as plain text that can be copied and sent.
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h } from "./dom.ts";
import type { Layout } from "./contract.ts";
import type { ViewportEnv } from "./measure.ts";

export interface LayoutProbe {
  layout(): Layout;
  env(): ViewportEnv;
  keyboard(): boolean;
}

export function techText(ctx: Ctx, p: LayoutProbe): string {
  const L = p.layout();
  const e = p.env();
  const ti = ctx.scene.techInfo?.();
  const std = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const r = (x: number) => Math.round(x * 10) / 10;
  const lines = [
    `mode ${L.mode} · scene ${r(L.scene.x)},${r(L.scene.y)} ${r(L.scene.w)}×${r(L.scene.h)} · usable ${L.w}×${L.h}`,
    `layout viewport ${e.clientW}×${e.clientH} · #app ${r(e.appW ?? 0)}×${r(e.appH ?? 0)} · inner ${innerWidth}×${innerHeight}`,
    `visualViewport ${e.vvW !== undefined ? r(e.vvW) + "×" + r(e.vvH ?? 0) : "–"} · keyboard ${p.keyboard() ? "open" : "no"}`,
    `safe area t${e.safe.top} r${e.safe.right} b${e.safe.bottom} l${e.safe.left} · dpr ${devicePixelRatio} · standalone ${std ? "yes" : "no"}`,
    `pointer ${matchMedia("(pointer: fine)").matches ? "fine" : "coarse"} · touch ${navigator.maxTouchPoints}`,
  ];
  if (ti) {
    lines.push(`scene ${ti.mode}${ti.reason ? " (" + ti.reason + ")" : ""} · webgl ${ti.webgl} · board px ${ti.tablePx} · probe ${ti.probe ? ti.probe.join(",") : "–"}`);
    lines.push(`renderer ${ti.renderer ?? "–"}`);
    if (ti.shaderLog) lines.push(`shader ${ti.shaderLog}`);
  } else lines.push(`scene ${ctx.scene.ok ? "webgl" : "fallback"} (no techInfo)`);
  lines.push(navigator.userAgent);
  return lines.join("\n");
}

export function techInfoContent(ctx: Ctx, p: LayoutProbe): HTMLElement {
  const pre = h("pre", { class: "tech" }, techText(ctx, p));
  const copy = h("button", { type: "button", class: "btn" }, t("tech.copy"));
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent ?? "");
      copy.textContent = t("tech.copied");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(pre);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }
  });
  return h("div", null, h("h2", { class: "stencil" }, t("tech.title")), pre, h("div", { class: "btn-row" }, copy));
}

/** ?debug=layout: live box with the same values, top left over the header */
export function mountDebugLayout(ctx: Ctx, p: LayoutProbe): void {
  const box = h("pre", { class: "debug-layout", "aria-hidden": "true" });
  document.body.append(box);
  const tick = () => {
    box.textContent = techText(ctx, p).split("\n").slice(0, 6).join("\n");
  };
  tick();
  setInterval(tick, 500);
}
