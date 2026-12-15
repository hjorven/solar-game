// "More" sheet (plan 3.1, 3.2): tabs Build, Projects, Swarm, Stars, Log (only unlocked ones), 48 px tabs,
// close button 48 x 48, swipe down to close. On tablet and PC the same element is the permanent list
// in the pult or column (no close). The launch form (2.7) opens in it as a page of its own.
import { t } from "../i18n/i18n.ts";
import type { UiUnlock } from "../story/types.ts";
import type { TabName } from "./ctx.ts";
import { h, setAttr, toggle } from "./dom.ts";
import { icon } from "./icons.ts";

export type SheetPage = TabName | "launch";

const TABS: TabName[] = ["build", "projects", "swarm", "stars", "log"];
const NEEDS: Record<TabName, UiUnlock | null> = { build: null, projects: "tab.projects", swarm: "tab.swarm", stars: "tab.stars", log: "tab.log" };

export function createSheet(panels: Record<SheetPage, HTMLElement>, cb: { onClose(): void; onTab(tab: SheetPage): void }) {
  const tabBtns = {} as Record<TabName, HTMLButtonElement>;
  const tabs = h("nav", { class: "tabs", role: "tablist" });
  for (const k of TABS) {
    const b = h("button", { type: "button", role: "tab", "data-tab": k });
    b.addEventListener("click", () => cb.onTab(k));
    tabBtns[k] = b;
    tabs.append(b);
  }
  const closeBtn = h("button", { type: "button", class: "icon-btn close" }, icon("down"));
  closeBtn.addEventListener("click", () => cb.onClose());
  // on the launch page the tabs give way to a plain label (the form is a page of its own)
  const label = h("div", { class: "sheet-label" });
  const head = h("div", { class: "sheet-head" }, tabs, label, closeBtn);
  const body = h("div", { class: "sheet-body" });
  const el = h("div", { class: "sheet", role: "region" }, head, body);
  let page: SheetPage = "build";

  // swipe down on the head closes (phone)
  let y0: number | null = null;
  head.addEventListener("pointerdown", (e) => {
    y0 = e.clientY;
  });
  head.addEventListener("pointerup", (e) => {
    if (y0 !== null && e.clientY - y0 > 48 && el.classList.contains("closable")) cb.onClose();
    y0 = null;
  });
  // iOS before 16: no overscroll-behavior; keep the page from rubber-banding at the list ends
  let ty = 0;
  body.addEventListener("touchstart", (e) => (ty = e.touches[0].clientY), { passive: true });
  body.addEventListener(
    "touchmove",
    (e) => {
      const dy = e.touches[0].clientY - ty;
      if ((body.scrollTop <= 0 && dy > 0) || (body.scrollTop + body.clientHeight >= body.scrollHeight && dy < 0)) e.cancelable && e.preventDefault();
    },
    { passive: false },
  );

  return {
    el,
    body,
    closeBtn,
    page: () => page,
    visibleTabs(unlocks: ReadonlySet<UiUnlock>): TabName[] {
      return TABS.filter((k) => !NEEDS[k] || unlocks.has(NEEDS[k]!));
    },
    show(p: SheetPage, unlocks: ReadonlySet<UiUnlock>, closable: boolean) {
      page = p;
      const vis = this.visibleTabs(unlocks);
      for (const k of TABS) {
        tabBtns[k].hidden = !vis.includes(k) || p === "launch";
        setAttr(tabBtns[k], "aria-selected", String(k === p));
        tabBtns[k].textContent = t(k === "log" ? "tab.log" : "tab." + k);
      }
      toggle(el, "closable", closable);
      toggle(el, "launch-page", p === "launch");
      label.textContent = p === "launch" ? t("launch.title").toUpperCase() : "";
      closeBtn.hidden = !closable;
      setAttr(closeBtn, "aria-label", t("ui.close"));
      setAttr(el, "aria-label", p === "launch" ? t("launch.title") : t("ui.moreAria"));
      const panel = panels[p];
      if (panel.parentElement !== body) {
        body.replaceChildren(panel);
        body.scrollTop = 0;
      }
    },
  };
}

export type Sheet = ReturnType<typeof createSheet>;
