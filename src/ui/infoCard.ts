// Info card per building (03 §5.2): PC hover 300 ms (click pins it), touch long press 400 ms as a sheet.
import { BUILDING, count, milestoneMult, payback, bonusOf, power as pw, massRate, setAutomation, type BuildingId } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h } from "./dom.ts";
import { dur, int, mass, pct, power } from "./format.ts";

let card: HTMLElement | null = null;
let timer = 0;
let pressedLong = false;

function autoLevel(id: BuildingId): number {
  const b = BUILDING[id];
  return b.kind === "gen" ? (b.phase === 1 ? 1 : 2) : 3;
}

function content(ctx: Ctx, id: BuildingId, interactive: boolean): HTMLElement {
  const s = ctx.s;
  const b = BUILDING[id];
  const n = count(s, id);
  const rows: [string, string][] = [];
  if (b.kind === "gen") {
    const tot = b.out * n * milestoneMult(n) * s.emul * bonusOf(s);
    rows.push([t("info.total"), power(tot)]);
    rows.push([t("info.share"), pct(tot / Math.max(1e-30, pw(s)), 1)]);
    const pb = payback(s, id);
    rows.push([t("info.payback"), pb === null ? t("info.none") : dur(pb)]);
  } else if (b.kind === "mass") {
    const tot = b.out * n * milestoneMult(n) * s.mmul * bonusOf(s);
    rows.push([t("info.total"), mass(tot) + "/s"]);
    rows.push([t("info.share"), pct(tot / Math.max(1e-30, massRate(s)), 1)]);
  } else rows.push([t("info.total"), int(n)]);
  if (b.milestones) {
    const next = n < 10 ? 10 : n < 25 ? 25 : n < 50 ? 50 : n < 100 ? 100 : Math.floor(n / 50) * 50 + 50;
    rows.push([t("info.next"), `${int(next)} (×${milestoneMult(next) / milestoneMult(n)})`]);
  }
  const lvl = autoLevel(id);
  const owned = s.auto >= lvl;
  const el = h("div", null, h("h4", null, t("b." + id) + " · " + int(n)));
  for (const [k, v] of rows) el.append(h("div", { class: "rd" }, h("span", { class: "k" }, k), h("span", null, v)));
  const autoRow = h("div", { class: "rd" }, h("span", { class: "k" }, t("info.auto")));
  if (!owned) autoRow.append(h("span", null, t("info.none")));
  else if (interactive) {
    const btn = h("button", { type: "button", class: "q-btn", "aria-pressed": String(s.autoOn[lvl - 1]) }, s.autoOn[lvl - 1] ? t("info.on") : t("info.off"));
    btn.addEventListener("click", () => {
      setAutomation(s, lvl, !s.autoOn[lvl - 1]);
      btn.setAttribute("aria-pressed", String(s.autoOn[lvl - 1]));
      btn.textContent = s.autoOn[lvl - 1] ? t("info.on") : t("info.off");
      ctx.rerender();
    });
    autoRow.append(btn);
  } else autoRow.append(h("span", null, s.autoOn[lvl - 1] ? t("info.on") : t("info.off")));
  el.append(autoRow);
  if (interactive) {
    const close = h("button", { type: "button", class: "btn", style: "margin-top:10px;width:100%" }, t("info.close"));
    close.addEventListener("click", hideInfo);
    el.append(close);
  }
  return el;
}

export function hideInfo(): void {
  card?.remove();
  card = null;
}

function showAt(ctx: Ctx, id: BuildingId, anchor: Element, sheet: boolean, pinned: boolean): void {
  hideInfo();
  const c = h("div", { class: "info-card" + (sheet ? " sheet-mode" : ""), role: sheet || pinned ? "dialog" : "tooltip" }, content(ctx, id, sheet || pinned));
  if (pinned || sheet) c.style.pointerEvents = "auto";
  document.body.append(c);
  if (!sheet) {
    const r = anchor.getBoundingClientRect();
    let x = r.right + 8;
    if (x + 290 > innerWidth) x = Math.max(8, r.left - 290);
    const y = Math.min(innerHeight - c.offsetHeight - 8, Math.max(8, r.top));
    c.style.left = x + "px";
    c.style.top = y + "px";
  }
  card = c;
}

export function attachInfo(ctx: Ctx, row: HTMLElement, id: BuildingId): void {
  row.addEventListener("pointerenter", (e) => {
    // hover cards only with a real mouse on a non-touch device (emulated mice on phones hover after a tap)
    if (e.pointerType !== "mouse" || ctx.touch) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => showAt(ctx, id, row, false, false), 300);
  });
  row.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer);
    if (card && card.getAttribute("role") === "tooltip") hideInfo();
  });
  const info = row.querySelector(".info") as HTMLElement;
  info.addEventListener("click", () => {
    if (pressedLong) return;
    if (!ctx.touch) showAt(ctx, id, row, false, true);
  });
  // long press on touch
  row.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    pressedLong = false;
    clearTimeout(timer);
    const sx = e.clientX, sy = e.clientY;
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) clearTimeout(timer);
    };
    row.addEventListener("pointermove", move);
    const up = () => {
      clearTimeout(timer);
      row.removeEventListener("pointermove", move);
    };
    row.addEventListener("pointerup", up, { once: true });
    row.addEventListener("pointercancel", up, { once: true });
    timer = window.setTimeout(() => {
      pressedLong = true;
      showAt(ctx, id, row, ctx.layout === "phone" || ctx.layout === "phoneq", ctx.layout !== "phone" && ctx.layout !== "phoneq");
    }, 400);
  });
  row.addEventListener(
    "click",
    (e) => {
      if (pressedLong) {
        e.stopPropagation();
        e.preventDefault();
        pressedLong = false;
      }
    },
    true,
  );
  row.addEventListener("contextmenu", (e) => e.preventDefault());
}

// close pinned card on outside click / Esc
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => {
    if (card && card.style.pointerEvents === "auto" && !card.contains(e.target as Node)) hideInfo();
  });
  document.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && card) hideInfo();
  });
}
