// The game UI, phone first (plan 3 and 4): header strip, big scene with radio line and power scale,
// offer strip, goal row, dial row, dock, "More" sheet, launch form. Every block is placed from planLayout().
import { catchFlare, tap, boostLeft, power, totalCoverage, UPGRADE, type GameEvent } from "../core/index.ts";
import { t, lang } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Phase, ScreenRect, SceneView } from "../render/types.ts";
import type { LogLine, StoryOutput, UiUnlock } from "../story/types.ts";
import type { Ctx, LayoutName, TabName } from "./ctx.ts";
import type { Insets, Layout, LayoutFlags, StoryUi, UiHooks } from "./contract.ts";
import { clear, h, setText, setAttr, toggle } from "./dom.ts";
import { siParts, massParts, energy, pct, power as fmtW, sig3, int } from "./format.ts";
import { createBuildList } from "./buildList.ts";
import { createProjects } from "./projects.ts";
import { createDial } from "./dial.ts";
import { createStars, sampleHistory } from "./stars.ts";
import { hideInfo } from "./infoCard.ts";
import { planLayout, phoneSheetH, HUD_WIDE, type Plan } from "./layout.ts";
import { createMeasurer } from "./measure.ts";
import { createRadio } from "./radio.ts";
import { createScale } from "./scale.ts";
import { createGoalRow } from "./goalRow.ts";
import { createOffer } from "./offer.ts";
import { createDock } from "./dock.ts";
import { createDialRow } from "./dialRow.ts";
import { createSheet, type SheetPage } from "./sheet.ts";
import { createLogbook } from "./logbook.ts";
import { createLaunchSheet } from "./launchSheet.ts";
import { createEarthGauge } from "./earthGauge.ts";
import { icon } from "./icons.ts";
import { deriveOutput } from "./storyFallback.ts";
import { mountDebugLayout, techInfoContent } from "./techInfo.ts";
import { runtime } from "./runtime.ts";

const ROMAN = ["", "I", "II", "III", "IV", "V"];

export interface Modal {
  close(): void;
  el: HTMLElement;
}

export function openModal(content: HTMLElement, opts: { wide?: boolean; closable?: boolean; onClose?: () => void; label?: string } = {}): Modal {
  hideInfo();
  const prevFocus = document.activeElement as HTMLElement | null;
  const box = h("div", { class: "modal" + (opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": opts.label ?? "" });
  const back = h("div", { class: "modal-back" }, box);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener("keydown", onKey, true);
    opts.onClose?.();
    prevFocus?.focus?.({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape" && opts.closable !== false) {
      e.stopPropagation();
      close();
    }
    if (e.code === "Tab") {
      const f = [...box.querySelectorAll<HTMLElement>("button:not([disabled]), input, textarea, select, [tabindex]")].filter((x) => x.offsetParent);
      if (!f.length) return;
      const first = f[0],
        last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  if (opts.closable !== false) {
    const x = h("button", { type: "button", class: "icon-btn x", "aria-label": t("menu.close") }, icon("close"));
    x.addEventListener("click", close);
    box.append(x);
  }
  box.append(content);
  document.body.append(back);
  document.addEventListener("keydown", onKey, true);
  setTimeout(() => (box.querySelector<HTMLElement>("button.primary, input, textarea, button:not(.x)") ?? box).focus?.({ preventScroll: true }), 30);
  return { close, el: box };
}

export interface UI {
  update(): void;
  frame(now: number): void;
  events(ev: GameEvent[]): void;
  relabel(): void;
  layout(): void;
  rebuildAll(): void;
  openPrestige(): void;
  keyboard(e: KeyboardEvent): void;
  announce(text: string): void;
  sceneHost: HTMLElement;
  sceneArea: HTMLElement;
  root: HTMLElement;
  stars: ReturnType<typeof createStars>;
  setBand(id: string, text: string | null, action?: { label: string; run: () => void }): void;
}

type Hooks = Pick<UiHooks, "openMenu" | "onTravel"> & Partial<UiHooks>;

const MODE_NAME: Record<Layout["mode"], LayoutName> = { phone: "phone", "phone-land": "phoneq", tablet: "tab", wide: "pc" };

function place(el: HTMLElement, r: ScreenRect | null): void {
  if (!r || r.w <= 0 || r.h <= 0) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  if (el.hidden) el.hidden = false;
  const st = el.style;
  const v = (x: number) => Math.round(x) + "px";
  if (st.left !== v(r.x)) st.left = v(r.x);
  if (st.top !== v(r.y)) st.top = v(r.y);
  if (st.width !== v(r.w)) st.width = v(r.w);
  if (st.height !== v(r.h)) st.height = v(r.h);
}

export function createUI(ctx: Ctx, root: HTMLElement, hooks: Hooks): UI & StoryUi {
  runtime.hooks = hooks;
  const fineMq = matchMedia("(pointer: fine)");

  // ---------- header ----------
  const brand = h("div", { class: "brand stencil" });
  const statEls: Record<string, { box: HTMLElement; k: HTMLElement; v: HTMLElement; u: HTMLElement }> = {};
  const stats = h("div", { class: "stats" });
  for (const id of ["energy", "power", "mass", "coverage", "k"]) {
    const k = h("span", { class: "k" });
    const v = h("span");
    const u = h("small");
    const box = h("div", { class: "stat", "data-stat": id }, k, h("span", { class: "v" }, v, u));
    box.hidden = true;
    statEls[id] = { box, k, v, u };
    stats.append(box);
  }
  const boost = h("span", { class: "boost", "aria-hidden": "true" });
  boost.hidden = true;
  statEls.power.box.querySelector(".v")!.append(boost);
  const earth = createEarthGauge(16);
  const earthBox = h("div", { class: "earth" }, earth.el);
  earthBox.hidden = true;
  const menuBtn = h("button", { type: "button", class: "icon-btn menu-btn hit48", "aria-haspopup": "dialog" }, icon("menu"));
  menuBtn.addEventListener("click", () => hooks.openMenu());
  const hud = h("header", { class: "hud" }, brand, stats, h("div", { class: "spacer" }), earthBox, menuBtn);

  // ---------- scene ----------
  const sceneHost = h("div", { class: "scene-host", role: "img" });
  const radio = createRadio(() => openTab("log"));
  const scale = createScale();
  const zIn = h("button", { type: "button", class: "zb", "aria-label": t("a11y.zoomIn") }, icon("plus"));
  const zOut = h("button", { type: "button", class: "zb", "aria-label": t("a11y.zoomOut") }, icon("minus"));
  zIn.addEventListener("click", () => ctx.scene.zoomBy(1.25));
  zOut.addEventListener("click", () => ctx.scene.zoomBy(0.8));
  scale.zoom.append(zIn, zOut);
  const fx = h("div", { class: "scene-fx", "aria-hidden": "true" });
  const sceneArea = h("section", { class: "scene-area", "aria-label": t("a11y.scene") }, sceneHost, fx, radio.el, scale.el);

  // ---------- below the scene ----------
  const goalRow = createGoalRow(() => onGoalTap());
  const offer = createOffer(ctx, () => update());
  const dialRow = createDialRow(ctx);
  const dock = createDock(ctx, () => (sheetOpen ? closeSheet() : openTab(ctx.tab === "log" ? "build" : ctx.tab)));
  // landscape phone: the free part of the panel shows the last radio lines (read-only, tap opens the log book)
  const spareHead = h("div", { class: "sp-h" });
  const spareList = h("ol", { class: "sp-l" });
  const spare = h("div", { class: "spare", "aria-hidden": "true" }, spareHead, spareList);
  spare.addEventListener("click", () => openTab("log"));
  let spareKey = "";
  // wide layouts: the empty column before the first unlock carries the mission line (review: empty column)
  const sideIntro = h("p", { class: "side-intro" }, t("game.tagline"));
  const side = h("div", { class: "side" }, sideIntro);

  // ---------- sheet ----------
  const build = createBuildList(ctx);
  const projects = createProjects(ctx);
  const dial = createDial(ctx);
  const stars = createStars(ctx);
  const logbook = createLogbook();
  const launch = createLaunchSheet(
    (card) => {
      closeSheet();
      hooks.onTravel(card);
    },
    () => closeSheet(),
    () => hooks.onSheet?.("chart"),
  );
  const sheet = createSheet({ build: build.el, projects: projects.el, swarm: dial.el, stars: stars.el, log: logbook.el, launch: launch.el }, { onClose: () => closeSheet(), onTab: (p) => openTab(p as TabName) });

  // ---------- misc ----------
  const panelBtn = h("button", { type: "button", class: "sr" }, t("ui.unfold"));
  panelBtn.addEventListener("click", () => panelTap());
  const frame2 = h("div", { class: "flare-frame", "aria-hidden": "true" });
  frame2.hidden = true;
  const live = h("div", { class: "sr", "aria-live": "polite" });
  const liveAssert = h("div", { class: "sr", "aria-live": "assertive" });
  const bands = h("div", { class: "bands" });
  root.textContent = "";
  root.append(side, hud, sceneArea, offer.el, goalRow.el, dialRow.el, dock.el, spare, sheet.el, panelBtn, frame2, live, liveAssert, bands);
  root.classList.add("game-surface");

  // ---------- story output ----------
  // the story layer (main.ts) feeds story() every frame. Until its first output only the menu shows
  // (no derived or demo output: what the player sees always comes from the director)
  let extOut: StoryOutput | null = null;
  const initial: StoryOutput = { ...deriveOutput(ctx.s), unlocks: new Set<UiUnlock>(["menu"]), clockRunning: false };
  let logSource: (() => LogLine[]) | null = null;
  const seenLines: LogLine[] = [];
  function out(_now?: number): StoryOutput {
    return extOut ?? initial;
  }

  // ---------- layout ----------
  const measurer = createMeasurer(root, () => relayout());
  let flags: LayoutFlags = { offer: false, dial: false, sheetOpen: false };
  let plan: Plan = planLayout(measurer.current(), flags);
  let sheetOpen = false;
  let sheetPage: SheetPage = "build";

  function sheetRect(p: Plan): ScreenRect | null {
    const v = measurer.current();
    if (p.mode === "phone" || p.mode === "phone-land") return sheetOpen ? p.sheet : null;
    if (sheetOpen && sheetPage === "launch") {
      if (p.mode === "tablet") {
        const hh = v.h - v.sat - HUD_WIDE - Math.round(0.45 * (v.h - v.sat));
        return { x: p.scene.x, y: v.h - hh, w: p.w, h: hh };
      }
      return { x: p.side!.x, y: p.hud.y + p.hud.h, w: p.side!.w, h: v.h - p.hud.y - p.hud.h - Math.max(0, v.sab) };
    }
    // tablet and PC: the list beside the scene appears with the dock (plan 2.3), not before unfolding
    return out().unlocks.has("dock") || ctx.tab === "log" ? p.list : null;
  }

  /** extra scene height over the still hidden goal row and dock (see relayout) */
  let extBottom = 0;
  function relayout() {
    const v = measurer.current();
    plan = planLayout(v, flags);
    const p = plan;
    ctx.layout = MODE_NAME[p.mode];
    root.dataset.mode = p.mode;
    toggle(root, "pointer-fine", fineMq.matches);
    place(hud, p.hud);
    // before goal and dock appear (first seconds) the scene reaches down over their empty slots; the bottom
    // inset keeps the framing, so nothing jumps when they appear (review: empty band under the Earth)
    const u0 = out().unlocks;
    extBottom = 0;
    const sc = { ...p.scene };
    if ((p.mode === "phone" || p.mode === "tablet") && !u0.has("goal") && !u0.has("dock")) {
      extBottom = Math.max(0, Math.round(v.h - Math.max(0, v.sab) - (sc.y + sc.h)));
      sc.h += extBottom;
    }
    place(sceneArea, sc);
    place(offer.el, p.offer);
    place(goalRow.el, p.goal);
    place(dialRow.el, p.dial);
    place(dock.el, p.dock);
    place(side, p.side);
    place(spare, p.spare);
    const sr = sheetRect(p);
    place(sheet.el, sr);
    const ph = p.mode === "phone" || p.mode === "phone-land";
    sheet.show(ph || sheetOpen ? sheetPage : (ctx.tab as SheetPage), out().unlocks, ph || sheetPage === "launch");
    toggle(sheet.el, "over", sheetOpen && (p.mode === "phone" || p.mode === "tablet"));
    scale.el.style.width = p.scaleW + "px";
    toggle(scale.el, "with-zoom", fineMq.matches && p.scaleW >= 40);
    goalRow.setWide(p.goal.w >= 400);
    dock.setSlots(p.dockSlots, p.more, out().unlocks.has("more"));
    toggle(dock.el, "cols2", p.dockCols === 2);
    // bands sit over the dock, never over the scene
    const b = bands.style;
    b.left = p.dock.x + 8 + "px";
    b.width = p.dock.w - 16 + "px";
    b.top = "";
    b.bottom = v.h - (p.dock.y + p.dock.h) + 4 + "px";
    b.maxHeight = p.dock.h + p.goal.h + "px";
    updateInsets();
    update();
  }

  // camera insets from real DOM rects (plan 3.4 point 5, 3.5)
  let lastInsets = "";
  function updateInsets() {
    const sa = sceneArea.getBoundingClientRect();
    if (!sa.width || !sa.height) return;
    const rr = radio.el.getBoundingClientRect();
    const sc = scale.rail.getBoundingClientRect();
    const top = radio.el.hidden || !rr.height ? plan.sceneInsets.top : Math.max(0, Math.round(rr.bottom - sa.top));
    // the scale's column is reserved per mode even while the scale is still hidden (plan 3.5: fixed insets)
    const right = scale.el.hidden || !sc.width ? plan.sceneInsets.right : Math.max(0, Math.round(sa.right - sc.left));
    let bottom = 0;
    if (!sheet.el.hidden) {
      const sh = sheet.el.getBoundingClientRect();
      if (sh.left < sa.right && sh.right > sa.left && sh.top < sa.bottom) bottom = Math.max(0, Math.round(sa.bottom - sh.top));
    }
    const keepFit = bottom > 0;
    bottom = Math.max(bottom, extBottom);
    const ins: Insets = { top, right, bottom, left: 0 };
    const k = JSON.stringify(ins) + keepFit;
    if (k === lastInsets) return;
    lastInsets = k;
    if (hooks.onSceneInsets) hooks.onSceneInsets(ins, keepFit);
    else ctx.scene.setSafeArea?.(ins, { keepFit });
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => updateInsets()) : null;
  for (const el of [sceneArea, radio.el, scale.rail, sheet.el]) ro?.observe(el);

  // ---------- sheet open / close ----------
  function openTab(tab: TabName | "launch") {
    hideInfo();
    if (tab !== "launch") {
      ctx.tab = tab;
      shownTab = tab;
    }
    const wasOpen = sheetOpen;
    sheetPage = tab;
    const ph = plan.mode === "phone" || plan.mode === "phone-land";
    sheetOpen = ph || tab === "launch";
    flags = { ...flags, sheetOpen: ph && sheetOpen };
    if (!wasOpen && sheetOpen) {
      sheet.el.classList.remove("in");
      void sheet.el.offsetWidth;
      sheet.el.classList.add("in");
    }
    hooks.onSheet?.(tab === "log" ? "log" : tab === "launch" ? "launch" : tab === "stars" ? "chart" : "more");
    if (tab === "launch") launch.render(ctx.s);
    if (tab === "stars") stars.refresh();
    if (tab === "log") renderLog();
    relayout();
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sheetPage = ctx.tab;
    flags = { ...flags, sheetOpen: false };
    relayout();
  }
  let shownTab: TabName = ctx.tab;

  function logLines(): LogLine[] {
    return logSource ? logSource() : seenLines;
  }
  function renderLog() {
    logbook.render(logLines());
  }
  function renderSpare() {
    if (!plan.spare || plan.spare.h < 80) {
      spare.classList.add("blank");
      return;
    }
    spare.classList.remove("blank");
    // the newest line stands in the radio line already; the strip shows the ones before it
    const lines = logLines().slice(1, 1 + Math.max(1, Math.floor((plan.spare.h - 28) / 40)));
    const k = lang() + plan.spare.h + "|" + lines.map((l) => l.id).join(",");
    if (k === spareKey) return;
    spareKey = k;
    spareHead.textContent = t("log.title").toUpperCase();
    clear(spareList);
    for (const l of lines) spareList.append(h("li", null, h("span", { class: "sp-v" }, (l.tag || t("voice." + l.voice)).toUpperCase() + " "), l.text));
    spare.classList.toggle("blank", lines.length === 0);
  }

  // ---------- scene input ----------
  sceneArea.addEventListener(
    "pointerdown",
    (e) => {
      const o = out();
      if (o.credits?.active) {
        hooks.onCreditsTap?.();
        return;
      }
      if (sheetOpen && (plan.mode === "phone" || plan.mode === "phone-land") && !scale.zoom.contains(e.target as Node)) {
        e.stopPropagation();
        e.preventDefault();
        closeSheet();
      }
    },
    true,
  );

  function panelTap() {
    if (hooks.onPanelButton) hooks.onPanelButton();
    else if (ctx.active && ctx.s.phase <= 2) tap(ctx.s);
  }

  function onGoalTap() {
    const g = out().goal;
    if (g.kind === "travel") return openTab("launch");
    if (g.kind === "flare") {
      if (ctx.active) catchFlare(ctx.s);
      return;
    }
    if (g.kind === "action") return panelTap();
    if (g.kind === "project" || g.kind === "ring" || g.kind === "finalAct") {
      if (out().unlocks.has("more")) openTab(g.kind === "project" ? "projects" : ctx.s.phase >= 5 ? "swarm" : "projects");
    }
  }

  // ---------- header ----------
  const disp: Record<string, number> = {};
  function soft(id: string, v: number): number {
    const d = disp[id];
    if (d === undefined || !Number.isFinite(d) || d <= 0 || v <= 0 || Math.abs(Math.log(v / d)) > 3) return (disp[id] = v);
    return (disp[id] = d * (v / d) ** 0.6);
  }
  function stat(id: string, label: string, parts: [string, string] | null) {
    const e = statEls[id];
    const on = parts !== null;
    if (e.box.hidden === on) e.box.hidden = !on;
    if (!parts) return;
    setText(e.k, label);
    setText(e.v, parts[0]);
    setText(e.u, parts[1]);
  }
  function updateHud(o: StoryOutput) {
    const s = ctx.s;
    const u = o.unlocks;
    const phone = plan.mode === "phone" || plan.mode === "phone-land";
    const P = power(s) * s.m.mult;
    const p5 = s.phase >= 5;
    const cov = totalCoverage(s);
    stat("energy", t("hud.energy"), u.has("hud.energy") ? siParts(soft("E", s.E), "J") : null);
    stat("power", t("hud.power"), u.has("hud.power") ? siParts(soft("P", P), "W") : null);
    stat("mass", t("hud.mass"), u.has("hud.mass") && !(phone && p5) ? massParts(soft("M", s.M)) : null);
    stat("coverage", t("hud.coverage"), p5 && u.has("hud.power") ? [cov >= 1e-4 ? pct(cov, cov < 0.1 ? 2 : 1).replace(" %", "") : "<0,01".replace(",", lang() === "de" ? "," : "."), "%"] : null);
    const k = o.scale.k;
    stat("k", "Kardashev", plan.mode === "tablet" && u.has("kardashev") && k !== null ? [k.toFixed(2).replace(".", lang() === "de" ? "," : "."), ""] : null);
    const vis = Object.values(statEls).filter((x) => !x.box.hidden);
    vis.forEach((x, i) => toggle(x.box, "first", i === 0));
    const anyStat = vis.length > 0;
    brand.hidden = anyStat;
    setText(brand, t("game.title"));
    toggle(hud, "small-v", phone && s.phase >= 3);
    const bl = boostLeft(s);
    boost.hidden = !(bl > 0);
    if (bl > 0) setText(boost, t("ui.boost", { m: Number.isInteger(s.flare.mult) ? String(s.flare.mult) : sig3(s.flare.mult) }));
    earthBox.hidden = !u.has("hud.earth");
    if (!earthBox.hidden) earth.set(o.scene.earthLights, t("scale.humanity") + " " + pct(o.scene.earthLights));
    setAttr(menuBtn, "aria-label", t("hud.menu"));
  }

  // ---------- stamps for new systems and finished orders ----------
  const STAMP_UNLOCKS: UiUnlock[] = ["more", "auto", "dial", "tab.log", "tab.stars"];
  let prevUnlocks: ReadonlySet<UiUnlock> | null = null;
  let lastLineId = "";

  // ---------- update (10 Hz from main, and after own changes) ----------
  let lastSummary = 0;
  let lastDescribe = 0;
  let sceneViewCache: SceneView | null = null;
  let lastNote = "";
  function update() {
    const s = ctx.s;
    const now = performance.now();
    const o = out(now);
    const u = o.unlocks;
    // flags for the split
    const wantOffer = u.has("offer") && offer.pick(s);
    const wantDial = u.has("dial") && s.phase >= 5;
    if (wantOffer !== flags.offer || wantDial !== flags.dial) {
      flags = { ...flags, offer: wantOffer, dial: wantDial };
      relayout();
      return;
    }
    updateHud(o);
    radio.story(o, now);
    // stamps
    if (prevUnlocks) for (const k of STAMP_UNLOCKS) if (u.has(k) && !prevUnlocks.has(k)) goalRow.stamp(t("stamp.approved"));
    if (prevUnlocks && u.has("more") !== prevUnlocks.has("more")) dock.setSlots(plan.dockSlots, plan.more, u.has("more"));
    if (prevUnlocks && ((u.has("dock") !== prevUnlocks.has("dock") && plan.list) || (extBottom > 0 && (u.has("goal") || u.has("dock"))))) {
      prevUnlocks = u;
      relayout();
      return;
    }
    prevUnlocks = u;
    const lid = o.line?.id ?? "";
    if (lid && lid !== lastLineId) {
      if (/^o\..+\.ok$/.test(lid)) goalRow.stamp(t("stamp.done"));
      if (!logSource && o.line) seenLines.unshift({ id: lid, voice: o.line.voice, tag: o.line.tag, star: s.starN, runT: s.t, text: o.line.text });
      lastLineId = lid;
    }
    renderSpare();
    // goal, scale, dock, offer, dial
    goalRow.el.hidden = !u.has("goal");
    if (u.has("goal")) goalRow.set(o.goal);
    scale.el.hidden = !u.has("scale");
    if (u.has("scale")) scale.set(o.scale, plan.scaleW >= 40, u.has("kardashev"));
    dock.el.hidden = !u.has("dock");
    sideIntro.hidden = u.has("dock");
    if (u.has("dock")) dock.update();
    if (flags.offer) offer.update();
    if (flags.dial) dialRow.update();
    // the 2D fallback gets a small note in the radio line
    const fallback = ctx.scene.mode ? ctx.scene.mode === "fallback" : !ctx.scene.ok;
    const note = fallback ? t("ui.fallback") : "";
    if (note !== lastNote) {
      lastNote = note;
      radio.setIdle(note);
    }
    // sheet contents
    const showsList = sheetOpen || plan.list !== null;
    if (showsList) {
      const pg = sheet.page();
      if (pg === "build") build.update();
      if (pg === "projects") projects.update();
      if (pg === "swarm") dial.update();
      if (pg === "stars") stars.update();
      if (pg === "log") renderLog();
    }
    // credits
    toggle(root, "credits", !!o.credits?.active);
    // a11y
    if (now - lastSummary > 10000) {
      lastSummary = now;
      setText(live, t("a11y.summary", { p: fmtW(power(s)), e: energy(s.E), goal: o.goal.title }));
    }
    if (now - lastDescribe > 2000) {
      lastDescribe = now;
      if (sceneViewCache) sceneHost.setAttribute("aria-label", describeScene(sceneViewCache, ctx.scene.board()));
    }
    sampleHistory(ctx);
  }

  function describeScene(v: SceneView, board: Phase): string {
    const c = (n: number, m: number) => (n > m ? `${m}+` : String(n));
    switch (board) {
      case 1:
        return t("scene.d1", { a: c(v.cells, 60), b: v.wings, c: c(v.smallsats, 12) });
      case 2:
        return t("scene.d2", { a: v.modules, b: v.mirrors });
      case 3:
        return t("scene.d3", { a: c(v.rovers, 40), b: v.drivers, c: v.plants });
      case 4:
        return t("scene.d4", { a: c(v.foundries, 40), b: v.tugs });
      default: {
        const star = ctx.s.starN ? t("star." + ctx.s.starN) : t("star.0");
        if (v.done) return t("scene.d5done", { star });
        if (v.finalAct) return t("scene.d5final", { star, p: pct(v.swarm.coverage, 1) });
        return t("scene.d5", { star, a: Math.min(12, v.swarm.closed), src: t("src." + ctx.s.star.srcName), p: pct(v.sourceUsed, 0) }) + (v.flareLeft > 0 ? t("scene.flare") : "");
      }
    }
  }

  // ---------- own animation frame: radio teleprinter ----------
  function loop(now: number) {
    requestAnimationFrame(loop);
    radio.frame(now);
  }
  requestAnimationFrame(loop);

  // ---------- feedback ----------
  function sysNote(text: string) {
    if (extOut) return; // the story layer speaks
    radio.sys(text);
  }
  ctx.toast = (text: string) => sysNote(text);

  let tapSum = 0;
  let tapAt = 0;
  let tapEl: HTMLElement | null = null;
  function tapFloat(gain: number) {
    if (document.documentElement.classList.contains("reduced")) return;
    const now = performance.now();
    if (tapEl && tapEl.isConnected && now - tapAt < 300) {
      tapSum += gain;
      tapEl.textContent = "+" + energy(tapSum);
      return;
    }
    tapSum = gain;
    tapAt = now;
    const r = sceneArea.getBoundingClientRect();
    const x = Math.round(r.width * 0.45 + (Math.random() * 40 - 20));
    const y = Math.round(34 + (r.height - 34) * 0.42);
    const el = h("div", { class: "tap-float", style: `left:${x}px;top:${y}px` }, "+" + energy(gain));
    fx.append(el);
    tapEl = el;
    setTimeout(() => el.remove(), 520);
  }
  ctx.flyFrom = () => {};

  function flareFrame() {
    frame2.hidden = false;
    setTimeout(() => (frame2.hidden = true), 160);
  }

  function events(ev: GameEvent[]) {
    const fxa = ctx.audio;
    const vib = ctx.settings.vibration;
    for (const e of ev) {
      switch (e.type) {
        case "tap":
          ctx.scene.event({ type: "tap" });
          fxa.click();
          vibrate(5, vib);
          tapFloat(e.gain);
          break;
        case "purchase":
          if (!e.auto) ctx.scene.event({ type: "purchase", building: e.building });
          break;
        case "milestone":
          ctx.scene.event({ type: "milestone", building: e.building });
          build.flash(e.building);
          fxa.chord();
          vibrate(15, vib);
          sysNote(t("toast.milestone", { name: t("b." + e.building) }));
          break;
        case "factoryMilestone":
          ctx.scene.event({ type: "factoryMilestone", n: e.n });
          fxa.twoTone();
          vibrate(10, vib);
          sysNote(t("toast.factories", { n: int(e.n) }));
          break;
        case "ringClosed":
          ctx.scene.event({ type: "ringClosed", ring: e.ring, companion: e.companion });
          fxa.bell();
          vibrate(40, vib);
          sysNote(t("toast.ring", { n: e.ring }));
          break;
        case "phaseChanged":
          ctx.scene.event({ type: "phaseChanged", phase: e.phase });
          fxa.chord(261.6, [0, 4, 7, 12]);
          vibrate(30, vib);
          radio.title(t("phase.stamp", { n: ROMAN[e.phase] ?? e.phase, name: t("phase." + e.phase) }).toUpperCase());
          relayout();
          break;
        case "flareSpawned":
          ctx.scene.event({ type: "flareSpawned" });
          fxa.shimmer();
          break;
        case "flareCaught":
          ctx.scene.event({ type: "flareCaught" });
          flareFrame();
          if (!e.auto) {
            fxa.chord(523, [0, 4, 7]);
            vibrate(20, vib);
          }
          break;
        case "finalActBegan":
          ctx.scene.event({ type: "finalActBegan" });
          setText(liveAssert, t("a11y.finalAct"));
          sysNote(t("a11y.finalAct"));
          break;
        case "starWrapped":
          ctx.scene.event({ type: "starWrapped" });
          setTimeout(() => {
            fxa.single();
            vibrate(60, vib);
          }, 3000);
          relayout();
          break;
        case "upgrade":
          if (!e.auto) sysNote(t("u." + e.id));
          if (/^rep|^cells/.test(e.id) && UPGRADE[e.id]?.phase === 5) dial.blink();
          break;
        case "project":
          sysNote(t("p." + e.id));
          break;
        case "powerMark":
          fxa.twoTone();
          sysNote(t("toast.mark", { mark: t("mark." + e.id), w: fmtW(e.w) }));
          break;
        case "achievement":
          sysNote(t("toast.achievement", { name: t("ach." + e.id) }));
          break;
        case "hint":
          sysNote(t("hint." + e.id));
          break;
        default:
          break;
      }
    }
  }

  // ---------- keyboard (plan 5.3) ----------
  function keyboard(e: KeyboardEvent) {
    if (document.querySelector(".modal-back")) return;
    const tgt = e.target as HTMLElement;
    const typing = tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.tagName === "SELECT");
    if (!ctx.active) return;
    const dm = /^Digit([1-7])$/.exec(e.code) || /^Numpad([1-7])$/.exec(e.code);
    if (dm && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const i = Number(dm[1]) - 1;
      if (e.shiftKey || i >= dock.ids().length) build.buyIndex(i, e.shiftKey);
      else dock.buyIndex(i);
      return;
    }
    if (typing && e.code !== "Escape") return;
    switch (e.code) {
      case "KeyQ":
        build.cycleQty();
        break;
      case "Space":
        if (tgt && (tgt.tagName === "BUTTON" || tgt.tagName === "A")) return;
        e.preventDefault();
        panelTap();
        break;
      case "KeyF":
        catchFlare(ctx.s);
        break;
      case "KeyL":
        openTab("log");
        break;
      case "KeyP":
        projects.buyOrQueue();
        break;
      case "Equal":
      case "NumpadAdd":
      case "BracketRight":
        ctx.scene.zoomBy(1.25);
        break;
      case "Minus":
      case "NumpadSubtract":
      case "Slash":
        ctx.scene.zoomBy(0.8);
        break;
      case "Escape":
        if (sheetOpen) closeSheet();
        else hooks.openMenu();
        break;
      default:
        if (e.key === "+") ctx.scene.zoomBy(1.25);
        else if (e.key === "-") ctx.scene.zoomBy(0.8);
        return;
    }
  }

  // ---------- bands (save problems, export reminder) ----------
  const bandMap = new Map<string, HTMLElement>();
  function setBand(id: string, text: string | null, action?: { label: string; run: () => void }) {
    bandMap.get(id)?.remove();
    bandMap.delete(id);
    if (text === null) return;
    const el = h("div", { class: "top-band", role: "status" }, h("span", null, text));
    if (action) {
      const b = h("button", { type: "button", class: "btn primary" }, action.label);
      b.addEventListener("click", action.run);
      el.append(b);
    }
    const x = h("button", { type: "button", class: "btn icon-only", "aria-label": t("menu.close") }, icon("close"));
    x.addEventListener("click", () => setBand(id, null));
    el.append(x);
    bands.append(el);
    bandMap.set(id, el);
  }

  function relabel() {
    build.relabel();
    projects.relabel();
    dial.relabel();
    stars.relabel();
    setAttr(sceneArea, "aria-label", t("a11y.scene"));
    setText(sideIntro, t("game.tagline"));
    setAttr(zIn, "aria-label", t("a11y.zoomIn"));
    setAttr(zOut, "aria-label", t("a11y.zoomOut"));
    panelBtn.textContent = t("ui.unfold");
    relayout();
  }

  // ---------- tech info, ?debug=layout ----------
  const probe = { layout: () => currentLayout(), env: () => measurer.env(), keyboard: () => measurer.keyboard() };
  runtime.openTechInfo = () => openModal(techInfoContent(ctx, probe), { label: t("tech.title") });
  if (new URLSearchParams(location.search).get("debug") === "layout") mountDebugLayout(ctx, probe);
  function currentLayout(): Layout {
    const p = plan;
    return { mode: p.mode, w: p.w, h: p.h, scene: p.scene, sceneInsets: p.sceneInsets, scaleW: p.scaleW, sheetH: p.mode === "phone" ? phoneSheetH(measurer.current().h, measurer.current().sat) : null };
  }

  relayout();

  const ui = {
    update,
    frame(_now: number) {
      void _now;
    },
    events,
    relabel,
    layout() {
      if (ctx.tab !== shownTab) {
        openTab(ctx.tab);
        return;
      }
      measurer.schedule();
    },
    rebuildAll() {
      relabel();
    },
    openPrestige() {
      if (ctx.s.done) openTab("launch");
    },
    keyboard,
    announce(text: string) {
      setText(liveAssert, text);
    },
    sceneHost,
    sceneArea,
    root,
    stars,
    setBand,
    // StoryUi
    story(o: StoryOutput) {
      const first = extOut === null;
      extOut = o;
      radio.story(o, performance.now());
      if (first) update();
    },
    setLogSource(read: () => LogLine[]) {
      logSource = read;
      if (sheet.page() === "log") renderLog();
    },
    currentLayout,
    set view(v: SceneView) {
      sceneViewCache = v;
    },
  };
  return ui as UI & StoryUi;
}
